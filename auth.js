const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const nodemailer = require("nodemailer");
const User = require("../models/User");

const router = express.Router();

// Helper: normalize email
function normalizeEmail(email) {
  return (email || "").trim().toLowerCase();
}

// Helper: create JWT
function createToken(user) {
  return jwt.sign(
    { id: user._id },
    process.env.JWT_SECRET || "dev_secret_key",
    { expiresIn: "7d" }
  );
}

// Optional: email transporter (dev-safe)
let transporter = null;
if (process.env.EMAIL_HOST && process.env.EMAIL_USER && process.env.EMAIL_PASS) {
  transporter = nodemailer.createTransport({
    host: process.env.EMAIL_HOST,
    port: Number(process.env.EMAIL_PORT || 587),
    secure: process.env.EMAIL_SECURE === "true",
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASS
    }
  });
}

// ---------- REGISTER ----------
router.post("/register", async (req, res) => {
  try {
    let { name, email, password } = req.body;
    email = normalizeEmail(email);

    if (!email || !password) {
      return res
        .status(400)
        .json({ message: "Email and password are required" });
    }

    const existing = await User.findOne({ email });
    if (existing) {
      return res
        .status(400)
        .json({ message: "User already exists with this email" });
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);

    const user = await User.create({
      name: name || "Player",
      email,
      passwordHash
    });

    const token = createToken(user);
    return res.json({
      message: "Registration successful",
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email
      }
    });
  } catch (err) {
    console.error("Register error:", err);
    return res.status(500).json({ message: "Server error" });
  }
});

// ---------- LOGIN ----------
router.post("/login", async (req, res) => {
  try {
    let { email, password } = req.body;
    email = normalizeEmail(email);

    if (!email || !password) {
      return res
        .status(400)
        .json({ message: "Email and password are required" });
    }

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(400).json({ message: "Invalid credentials" });
    }

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      return res.status(400).json({ message: "Invalid credentials" });
    }

    const token = createToken(user);
    return res.json({
      message: "Login successful",
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email
      }
    });
  } catch (err) {
    console.error("Login error:", err);
    return res.status(500).json({ message: "Server error" });
  }
});

// ---------- FORGOT PASSWORD (STEP 1: send OTP) ----------
router.post("/forgot/start", async (req, res) => {
  try {
    let { email } = req.body;
    email = normalizeEmail(email);

    if (!email) {
      return res.status(400).json({ message: "Email is required" });
    }

    const user = await User.findOne({ email });
    if (!user) {
      // Do not reveal that user does not exist for security
      return res.json({
        message: "If this email exists, an OTP has been sent"
      });
    }

    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const expires = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    user.resetOtp = otp;
    user.resetOtpExpires = expires;
    await user.save();

    // Try to send email if transporter configured
    if (transporter) {
      try {
        await transporter.sendMail({
          from: process.env.EMAIL_FROM || process.env.EMAIL_USER,
          to: email,
          subject: "Your CodeQuest password reset OTP",
          text: `Your OTP is ${otp}. It will expire in 10 minutes.`
        });
      } catch (mailErr) {
        console.error("Error sending OTP email:", mailErr);
      }
    }

    console.log("Password reset OTP for", email, "=>", otp);

    return res.json({
      message:
        "OTP generated. Check your email (or ask the developer to check server logs in dev)."
    });
  } catch (err) {
    console.error("Forgot-start error:", err);
    return res.status(500).json({ message: "Server error" });
  }
});

// ---------- FORGOT PASSWORD (STEP 2: verify OTP + set new password) ----------
router.post("/forgot/verify", async (req, res) => {
  try {
    let { email, otp, newPassword } = req.body;
    email = normalizeEmail(email);

    if (!email || !otp || !newPassword) {
      return res
        .status(400)
        .json({ message: "Email, OTP and new password are required" });
    }

    const user = await User.findOne({ email });
    if (
      !user ||
      !user.resetOtp ||
      !user.resetOtpExpires ||
      user.resetOtp !== otp ||
      user.resetOtpExpires.getTime() < Date.now()
    ) {
      return res.status(400).json({ message: "Invalid or expired OTP" });
    }

    const salt = await bcrypt.genSalt(10);
    user.passwordHash = await bcrypt.hash(newPassword, salt);
    user.resetOtp = undefined;
    user.resetOtpExpires = undefined;
    await user.save();

    return res.json({ message: "Password reset successful. You can login now." });
  } catch (err) {
    console.error("Forgot-verify error:", err);
    return res.status(500).json({ message: "Server error" });
  }
});

module.exports = router;
