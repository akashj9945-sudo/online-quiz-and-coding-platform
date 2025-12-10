const mongoose = require("mongoose");

const stageSchema = new mongoose.Schema(
  {
    title: { type: String, required: true },
    question: { type: String, required: true },
    correctAnswer: { type: String, required: true },
    xp: { type: Number, default: 20 },
    difficulty: { type: String, default: "Beginner" },
    order: { type: Number, default: 1 }
  },
  { timestamps: true }
);

module.exports = mongoose.model("Stage", stageSchema);
