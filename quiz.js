const express = require("express");
const Stage = require("../models/Stage");
const User = require("../models/User");
const auth = require("../middleware/auth");

const router = express.Router();

router.get("/stages", auth, async (req, res) => {
  try {
    const stages = await Stage.find().sort({ order: 1 });
    res.json(stages);
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

router.post("/submit", auth, async (req, res) => {
  try {
    const { stageId, answer } = req.body;
    if (!stageId || !answer) {
      return res.status(400).json({ message: "stageId and answer are required" });
    }

    const stage = await Stage.findById(stageId);
    if (!stage) {
      return res.status(404).json({ message: "Stage not found" });
    }

    const given = answer.trim().toLowerCase();
    const correct = stage.correctAnswer.trim().toLowerCase();

    if (given !== correct) {
      return res.status(200).json({ correct: false, message: "Incorrect answer" });
    }

    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    const beforeLevel = user.level;

    user.xp += stage.xp;
    user.level = Math.floor(user.xp / 100) + 1;
    if (user.currentStage < stage.order + 1) {
      user.currentStage = stage.order + 1;
    }

    if (user.xp >= 100 && !user.badges.includes("Century XP")) {
      user.badges.push("Century XP");
    }

    await user.save();

    res.json({
      correct: true,
      xpGained: stage.xp,
      xp: user.xp,
      level: user.level,
      leveledUp: user.level > beforeLevel,
      badges: user.badges
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

module.exports = router;
