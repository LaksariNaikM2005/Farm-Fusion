import mongoose from "mongoose";

const questionSchema = new mongoose.Schema({
  questionText: { type: String, required: true },
  options: [{ type: String, required: true }],
  correctOptionIndex: { type: Number, required: true, min: 0 },
  marks: { type: Number, default: 1, min: 1 },
  explanation: { type: String, trim: true },
});

const quizSchema = new mongoose.Schema(
  {
    courseId: { type: mongoose.Schema.Types.ObjectId, ref: "Course", required: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, trim: true },
    passingScorePercentage: { type: Number, default: 60, min: 1, max: 100 },
    durationMinutes: { type: Number, default: 15 },
    questions: [questionSchema],
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

quizSchema.index({ courseId: 1, isActive: 1 });

export default mongoose.model("Quiz", quizSchema);
