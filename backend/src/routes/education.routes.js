import express from "express";
import {
  createCourse,
  listCourses,
  getCourseDetails,
  enrollInCourse,
  createQuiz,
  getQuizForStudent,
  submitQuiz,
  getStudentAttempts,
  createCaseStudy,
  listCaseStudies,
  getCaseStudyById,
  submitStudentDiagnosis,
  reviewCaseStudy,
  getStudentDashboard,
  listAllQuizzes,
  submitDirectQuiz,
} from "../controllers/education.controller.js";
import { requireAuthentication, requireRole, requireVerifiedSpecialist } from "../middleware/rbac.middleware.js";

const router = express.Router();

router.use(requireAuthentication);

// Student Dashboard & Quizzes Hub
router.get("/dashboard", getStudentDashboard);
router.get("/quizzes", listAllQuizzes);
router.post("/quizzes/:quizId/submit", submitDirectQuiz);

// Courses
router.post("/courses", requireRole("PROFESSOR", "SCIENTIST", "BUILDER_ADMIN"), requireVerifiedSpecialist, createCourse);
router.get("/courses", listCourses);
router.get("/courses/:courseId", getCourseDetails);
router.post("/courses/:courseId/enroll", enrollInCourse);

// Quizzes
router.post("/courses/:courseId/quizzes", requireRole("PROFESSOR", "SCIENTIST", "BUILDER_ADMIN"), requireVerifiedSpecialist, createQuiz);
router.get("/quizzes/:quizId", getQuizForStudent);
router.get("/quizzes/:quizId/attempts", getStudentAttempts);

// Tripartite Case Studies
router.post("/cases", createCaseStudy);
router.get("/cases", listCaseStudies);
router.get("/cases/:caseId", getCaseStudyById);
router.post("/cases/:caseId/diagnose", requireRole("STUDENT", "BUILDER_ADMIN"), submitStudentDiagnosis);
router.post(
  "/cases/:caseId/review",
  requireRole("PROFESSOR", "SCIENTIST", "EXPERT", "BUILDER_ADMIN"),
  requireVerifiedSpecialist,
  reviewCaseStudy
);

export default router;
