require("dotenv").config();
const mongoose = require("mongoose");
const Stage = require("./models/Stage");

async function run() {
  await mongoose.connect(process.env.MONGO_URI, {
    useNewUrlParser: true,
    useUnifiedTopology: true
  });

  await Stage.deleteMany({});

  await Stage.insertMany([
    {
      title: "Variables (Basics)",
      question: "In JavaScript, declare a variable named x and assign it the number 5. What is the exact code?",
      correctAnswer: "let x = 5;",
      xp: 20,
      difficulty: "Beginner",
      order: 1
    },
    {
      title: "Console Output (Java)",
      question: "In Java, print 'Hello World' to the console using System.out.",
      correctAnswer: "System.out.println(\"Hello World\");",
      xp: 25,
      difficulty: "Beginner",
      order: 2
    }
  ]);

  console.log("Stages seeded");
  await mongoose.disconnect();
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
