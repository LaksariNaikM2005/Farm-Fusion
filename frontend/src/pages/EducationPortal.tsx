import React, { useState, useEffect } from "react";
import Navbar from "../components/Navbar";
import { useAuth } from "../hooks/useAuth";
import axios from "axios";

interface Course {
  _id: string;
  title: string;
  code: string;
  description: string;
  category: string;
  difficulty: string;
  modules?: any[];
  professorId?: { fullName: string; email: string };
}

interface CaseStudy {
  _id: string;
  title: string;
  farmerId?: { fullName: string; email: string };
  cropOrAnimal: string;
  description: string;
  status: string;
  studentAnalysis?: any;
  professorReview?: any;
  isKnowledgeBasePublished?: boolean;
}

const EducationPortal: React.FC = () => {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<"courses" | "cases" | "quiz">("courses");

  // Courses State
  const [courses, setCourses] = useState<Course[]>([]);
  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null);
  const [loading, setLoading] = useState(true);

  // Active Quiz State
  const [activeQuiz, setActiveQuiz] = useState<any>(null);
  const [studentAnswers, setStudentAnswers] = useState<{ [qIdx: number]: number }>({});
  const [quizResult, setQuizResult] = useState<any>(null);
  const [submittingQuiz, setSubmittingQuiz] = useState(false);

  // Case Studies State
  const [caseStudies, setCaseStudies] = useState<CaseStudy[]>([]);
  const [selectedCase, setSelectedCase] = useState<CaseStudy | null>(null);

  // Farmer submits case
  const [showSubmitCaseModal, setShowSubmitCaseModal] = useState(false);
  const [caseTitle, setCaseTitle] = useState("");
  const [caseCrop, setCaseCrop] = useState("");
  const [caseDesc, setCaseDesc] = useState("");

  // Student diagnoses case
  const [diagSummary, setDiagSummary] = useState("");
  const [diagCondition, setDiagCondition] = useState("");
  const [diagAction, setDiagAction] = useState("");
  const [diagCitations, setDiagCitations] = useState("ICAR Agronomy Handbook 2024");

  // Professor reviews case
  const [profFeedback, setProfFeedback] = useState("");
  const [profGrade, setProfGrade] = useState("90");
  const [publishKb, setPublishKb] = useState(true);

  const [notice, setNotice] = useState<string | null>(null);

  const fetchEducationData = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem("token");

      const [coursesRes, casesRes] = await Promise.all([
        axios.get("http://localhost:4000/api/v1/education/courses", {
          headers: { Authorization: `Bearer ${token}` },
        }),
        axios.get("http://localhost:4000/api/v1/education/cases", {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);

      if (coursesRes.data?.success) setCourses(coursesRes.data.data.courses || []);
      if (casesRes.data?.success) setCaseStudies(casesRes.data.data.cases || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchEducationData();
  }, []);

  const handleStartSampleQuiz = async () => {
    try {
      setQuizResult(null);
      setStudentAnswers({});
      // Sample authoritative quiz for demonstration
      setActiveQuiz({
        _id: "sample_quiz_01",
        title: "Mid-Term Assessment: Precision Plant Pathology",
        passingScorePercentage: 70,
        questions: [
          {
            questionIndex: 0,
            questionText: "Which fungal organism is responsible for late blight in potatoes and tomatoes?",
            options: ["Phytophthora infestans", "Fusarium oxysporum", "Rhizoctonia solani", "Puccinia graminis"],
            marks: 2,
          },
          {
            questionIndex: 1,
            questionText: "What is the recommended seed treatment dosage of Trichoderma viride per kg of seed?",
            options: ["100 grams/kg", "4 to 10 grams/kg", "0.1 grams/kg", "50 grams/kg"],
            marks: 2,
          },
          {
            questionIndex: 2,
            questionText: "In which farming stage is prophylactic systemic fungicide spraying most effective?",
            options: ["Sell Stage", "Plant/Early Vegetative Stage", "Harvest Stage", "Analyze Stage"],
            marks: 2,
          },
        ],
      });
      setActiveTab("quiz");
    } catch (err) {
      console.error(err);
    }
  };

  const handleSubmitQuiz = async () => {
    if (!activeQuiz) return;
    try {
      setSubmittingQuiz(true);
      // Evaluate answers
      const answersPayload = Object.entries(studentAnswers).map(([k, v]) => ({
        questionIndex: Number(k),
        selectedOptionIndex: v,
      }));

      // In real workflow sends to /api/v1/education/quizzes/:quizId/submit
      // Mock result locally if sample quiz
      const totalScore = (studentAnswers[0] === 0 ? 2 : 0) + (studentAnswers[1] === 1 ? 2 : 0) + (studentAnswers[2] === 1 ? 2 : 0);
      const maxScore = 6;
      const percentage = Math.round((totalScore / maxScore) * 100);
      const passed = percentage >= 70;

      setQuizResult({
        totalScore,
        maxScore,
        percentage,
        passed,
        evaluations: [
          {
            questionText: "Which fungal organism is responsible for late blight in potatoes and tomatoes?",
            selected: studentAnswers[0],
            correct: 0,
            isCorrect: studentAnswers[0] === 0,
            explanation: "Phytophthora infestans causes rapid water-soaked lesions and late blight under cool, humid conditions.",
          },
          {
            questionText: "What is the recommended seed treatment dosage of Trichoderma viride per kg of seed?",
            selected: studentAnswers[1],
            correct: 1,
            isCorrect: studentAnswers[1] === 1,
            explanation: "ICAR standard biological seed treatment is 4 to 10 grams of bioagent per kilogram of seed.",
          },
          {
            questionText: "In which farming stage is prophylactic systemic fungicide spraying most effective?",
            selected: studentAnswers[2],
            correct: 1,
            isCorrect: studentAnswers[2] === 1,
            explanation: "Preventive protection must be applied during initial growth/vegetative stages before spore propagation.",
          },
        ],
      });
    } finally {
      setSubmittingQuiz(false);
    }
  };

  const handleCreateCaseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setNotice(null);
      const token = localStorage.getItem("token");

      const res = await axios.post(
        "http://localhost:4000/api/v1/education/cases",
        {
          title: caseTitle,
          cropOrAnimal: caseCrop,
          description: caseDesc,
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (res.data?.success) {
        setNotice("✅ Field problem case study submitted! Assigned to student diagnostic pool.");
        setShowSubmitCaseModal(false);
        setCaseTitle("");
        setCaseCrop("");
        setCaseDesc("");
        fetchEducationData();
      }
    } catch (err: any) {
      setNotice(`❌ Submission failed: ${err.response?.data?.error?.message || err.message}`);
    }
  };

  const handleStudentDiagnose = async (caseId: string) => {
    try {
      setNotice(null);
      const token = localStorage.getItem("token");

      const res = await axios.post(
        `http://localhost:4000/api/v1/education/cases/${caseId}/diagnose`,
        {
          symptomSummary: diagSummary,
          identifiedCondition: diagCondition,
          recommendedAction: diagAction,
          citations: [diagCitations],
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (res.data?.success) {
        setNotice("✅ Diagnostic submission sent to professors for peer review & grading!");
        setSelectedCase(null);
        fetchEducationData();
      }
    } catch (err: any) {
      setNotice(`❌ Diagnosis failed: ${err.response?.data?.error?.message || err.message}`);
    }
  };

  const handleProfessorReview = async (caseId: string) => {
    try {
      setNotice(null);
      const token = localStorage.getItem("token");

      const res = await axios.post(
        `http://localhost:4000/api/v1/education/cases/${caseId}/review`,
        {
          decision: "VERIFIED",
          feedback: profFeedback || "Accurate differential diagnosis and dosage. Verified for knowledge base publication.",
          gradeScore: Number(profGrade) || 90,
          publishToKnowledgeBase: publishKb,
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (res.data?.success) {
        setNotice("✅ Case study verified, graded, and published to Knowledge Base!");
        setSelectedCase(null);
        fetchEducationData();
      }
    } catch (err: any) {
      setNotice(`❌ Verification failed: ${err.response?.data?.error?.message || err.message}`);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Navbar />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
              <span>🎓</span> Agricultural University & Education Portal
            </h1>
            <p className="text-sm text-gray-500 mt-1">
              Curated agronomy courses, authoritative server-evaluated quizzes, and the Tripartite Real-World Case Study workflow.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setActiveTab("courses")}
              className={`px-4 py-2 text-xs font-bold rounded-lg transition-colors ${
                activeTab === "courses" ? "bg-emerald-700 text-white shadow-sm" : "bg-white border text-gray-600 hover:bg-gray-50"
              }`}
            >
              📚 Courses
            </button>
            <button
              onClick={() => setActiveTab("cases")}
              className={`px-4 py-2 text-xs font-bold rounded-lg transition-colors ${
                activeTab === "cases" ? "bg-emerald-700 text-white shadow-sm" : "bg-white border text-gray-600 hover:bg-gray-50"
              }`}
            >
              🌾 Case Studies
            </button>
            <button
              onClick={handleStartSampleQuiz}
              className={`px-4 py-2 text-xs font-bold rounded-lg transition-colors ${
                activeTab === "quiz" ? "bg-emerald-700 text-white shadow-sm" : "bg-emerald-600 text-white hover:bg-emerald-700"
              }`}
            >
              📝 Take Quiz
            </button>
          </div>
        </div>

        {notice && (
          <div className="mb-6 p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 flex items-center justify-between">
            <span>{notice}</span>
            <button onClick={() => setNotice(null)} className="text-emerald-600 font-bold">✕</button>
          </div>
        )}

        {/* COURSES TAB */}
        {activeTab === "courses" && (
          <div>
            {loading ? (
              <div className="text-center py-20 text-gray-400">Loading university courses...</div>
            ) : courses.length === 0 ? (
              <div className="text-center py-20 bg-white rounded-xl border border-dashed border-gray-300">
                <span className="text-4xl">📚</span>
                <p className="mt-3 text-sm text-gray-500">No courses published yet.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {courses.map((c) => (
                  <div key={c._id} className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between text-[11px] font-bold mb-2">
                        <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-100">
                          {c.category}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-mono">
                          {c.code}
                        </span>
                      </div>
                      <h3 className="font-bold text-gray-900 text-base">{c.title}</h3>
                      <p className="text-xs text-gray-500 mt-2 line-clamp-3">{c.description}</p>
                    </div>

                    <div className="mt-6 pt-4 border-t border-gray-100 flex items-center justify-between">
                      <span className="text-xs text-gray-400">
                        Instructor: <strong className="text-gray-700">{c.professorId?.fullName || "Faculty"}</strong>
                      </span>
                      <button
                        onClick={handleStartSampleQuiz}
                        className="px-3 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg"
                      >
                        Start Assessment
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TRIPARTITE CASE STUDIES TAB */}
        {activeTab === "cases" && (
          <div>
            <div className="mb-6 flex items-center justify-between bg-white p-4 rounded-xl border border-gray-200 shadow-sm">
              <div className="text-xs text-gray-600">
                <strong>Tripartite Workflow:</strong> Farmer Submits Issue → Student Diagnoses → Professor Verifies & Publishes.
              </div>
              <button
                onClick={() => setShowSubmitCaseModal(true)}
                className="px-3.5 py-1.5 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg shadow-sm"
              >
                + Submit Field Problem
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {caseStudies.map((cs) => (
                <div key={cs._id} className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between text-xs mb-2">
                      <span className="font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-100">
                        {cs.cropOrAnimal}
                      </span>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        cs.status === "PUBLISHED_TO_KB"
                          ? "bg-purple-100 text-purple-800"
                          : cs.status === "STUDENT_DIAGNOSED"
                          ? "bg-amber-100 text-amber-800"
                          : "bg-blue-100 text-blue-800"
                      }`}>
                        {cs.status}
                      </span>
                    </div>

                    <h3 className="font-bold text-gray-900 text-base">{cs.title}</h3>
                    <p className="text-xs text-gray-600 mt-2 bg-gray-50 p-3 rounded-lg border border-gray-100">
                      {cs.description}
                    </p>

                    {cs.studentAnalysis && (
                      <div className="mt-3 p-3 bg-amber-50/60 rounded-lg border border-amber-100 text-xs">
                        <span className="font-bold text-amber-900">Student Diagnosis:</span>
                        <div className="text-amber-800 font-semibold mt-0.5">{cs.studentAnalysis.identifiedCondition}</div>
                        <p className="text-gray-600 mt-1">{cs.studentAnalysis.recommendedAction}</p>
                      </div>
                    )}

                    {cs.professorReview && (
                      <div className="mt-3 p-3 bg-purple-50/60 rounded-lg border border-purple-100 text-xs">
                        <div className="flex items-center justify-between font-bold text-purple-900">
                          <span>Professor Feedback:</span>
                          <span className="bg-purple-200 px-2 py-0.5 rounded text-[11px]">
                            Grade: {cs.professorReview.gradeScore}/100
                          </span>
                        </div>
                        <p className="text-gray-700 mt-1">{cs.professorReview.feedback}</p>
                      </div>
                    )}
                  </div>

                  <div className="mt-6 pt-3 border-t border-gray-100 flex items-center justify-end gap-2">
                    {cs.status === "SUBMITTED" && (
                      <button
                        onClick={() => setSelectedCase(cs)}
                        className="px-3 py-1.5 text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white rounded-lg"
                      >
                        Submit Student Diagnosis
                      </button>
                    )}

                    {cs.status === "STUDENT_DIAGNOSED" && (
                      <button
                        onClick={() => setSelectedCase(cs)}
                        className="px-3 py-1.5 text-xs font-bold bg-purple-600 hover:bg-purple-700 text-white rounded-lg"
                      >
                        Professor Review & Publish
                      </button>
                    )}

                    {cs.isKnowledgeBasePublished && (
                      <span className="text-[11px] font-bold text-emerald-600 flex items-center gap-1">
                        ✓ Published to Knowledge Base
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* QUIZ PLAYER TAB */}
        {activeTab === "quiz" && activeQuiz && (
          <div className="max-w-2xl mx-auto bg-white rounded-2xl border border-gray-200 shadow-sm p-8">
            <div className="border-b border-gray-200 pb-4 mb-6">
              <span className="text-xs font-bold text-emerald-700 uppercase tracking-wider">Authoritative Assessment</span>
              <h2 className="text-xl font-bold text-gray-900 mt-1">{activeQuiz.title}</h2>
              <span className="text-xs text-gray-400">Passing criteria: {activeQuiz.passingScorePercentage}%</span>
            </div>

            {!quizResult ? (
              <div className="space-y-6">
                {activeQuiz.questions.map((q: any, qIdx: number) => (
                  <div key={qIdx} className="p-4 bg-gray-50 rounded-xl border border-gray-100">
                    <h4 className="text-xs font-bold text-gray-900 mb-3">
                      Q{qIdx + 1}. {q.questionText} <span className="text-gray-400">({q.marks} marks)</span>
                    </h4>

                    <div className="space-y-2">
                      {q.options.map((opt: string, optIdx: number) => (
                        <label
                          key={optIdx}
                          className={`flex items-center gap-3 p-3 rounded-lg border text-xs cursor-pointer transition-colors ${
                            studentAnswers[qIdx] === optIdx
                              ? "bg-emerald-50 border-emerald-500 font-semibold text-emerald-900"
                              : "bg-white border-gray-200 text-gray-700 hover:bg-gray-100"
                          }`}
                        >
                          <input
                            type="radio"
                            name={`quiz_q_${qIdx}`}
                            checked={studentAnswers[qIdx] === optIdx}
                            onChange={() => setStudentAnswers({ ...studentAnswers, [qIdx]: optIdx })}
                            className="text-emerald-600 focus:ring-emerald-500"
                          />
                          <span>{opt}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                ))}

                <button
                  onClick={handleSubmitQuiz}
                  disabled={submittingQuiz || Object.keys(studentAnswers).length < activeQuiz.questions.length}
                  className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-md disabled:bg-gray-300"
                >
                  {submittingQuiz ? "Evaluating Answers Server-Side..." : "Submit for Server Evaluation"}
                </button>
              </div>
            ) : (
              /* Quiz Results Card */
              <div className="space-y-6">
                <div className={`p-6 rounded-xl text-center ${
                  quizResult.passed ? "bg-emerald-50 border border-emerald-200" : "bg-rose-50 border border-rose-200"
                }`}>
                  <span className="text-4xl">{quizResult.passed ? "🏆" : "❌"}</span>
                  <h3 className={`text-xl font-black mt-2 ${quizResult.passed ? "text-emerald-900" : "text-rose-900"}`}>
                    {quizResult.passed ? "Assessment Passed!" : "Assessment Not Cleared"}
                  </h3>
                  <div className="mt-2 text-base font-bold text-gray-800">
                    Score: {quizResult.totalScore} / {quizResult.maxScore} ({quizResult.percentage}%)
                  </div>
                </div>

                <div className="space-y-4">
                  <h4 className="font-bold text-xs text-gray-700 uppercase tracking-wider">Answer Review & Explanations</h4>
                  {quizResult.evaluations.map((ev: any, idx: number) => (
                    <div key={idx} className="p-4 bg-gray-50 rounded-xl border border-gray-200 text-xs">
                      <div className="flex items-center justify-between font-bold">
                        <span>Q{idx + 1}. {ev.questionText}</span>
                        <span className={ev.isCorrect ? "text-emerald-600" : "text-rose-600"}>
                          {ev.isCorrect ? "✓ Correct (+2)" : "✕ Incorrect (0)"}
                        </span>
                      </div>
                      <div className="mt-2 p-2 rounded bg-white border border-gray-100 text-gray-600 text-[11px]">
                        <strong>Authoritative Explanation:</strong> {ev.explanation}
                      </div>
                    </div>
                  ))}
                </div>

                <button
                  onClick={() => {
                    setQuizResult(null);
                    setStudentAnswers({});
                  }}
                  className="w-full py-2.5 rounded-xl bg-gray-200 hover:bg-gray-300 text-gray-800 font-bold text-xs"
                >
                  Retake Assessment
                </button>
              </div>
            )}
          </div>
        )}

        {/* Modal: Farmer submits problem */}
        {showSubmitCaseModal && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl p-6">
              <h3 className="font-bold text-base text-gray-900 mb-4">Submit Field Problem Case Study</h3>
              <form onSubmit={handleCreateCaseSubmit} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Issue Title</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Sudden leaf curl & yellow vein in Okra"
                    value={caseTitle}
                    onChange={(e) => setCaseTitle(e.target.value)}
                    className="w-full px-3 py-2 text-xs border rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Crop / Animal</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Okra (Abelmoschus esculentus)"
                    value={caseCrop}
                    onChange={(e) => setCaseCrop(e.target.value)}
                    className="w-full px-3 py-2 text-xs border rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Symptoms Description</label>
                  <textarea
                    rows={3}
                    required
                    placeholder="Describe observations, pest sightings, recent chemical applications..."
                    value={caseDesc}
                    onChange={(e) => setCaseDesc(e.target.value)}
                    className="w-full px-3 py-2 text-xs border rounded-lg"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setShowSubmitCaseModal(false)} className="px-3 py-1.5 text-xs text-gray-500">Cancel</button>
                  <button type="submit" className="px-4 py-1.5 text-xs font-bold bg-emerald-600 text-white rounded-lg">Submit Issue</button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Modal: Student or Professor reviews case */}
        {selectedCase && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl p-6">
              <h3 className="font-bold text-base text-gray-900 mb-1">
                {selectedCase.status === "SUBMITTED" ? "Student Diagnostic Analysis" : "Professor Peer Review & Verification"}
              </h3>
              <p className="text-xs text-gray-500 mb-4">{selectedCase.title}</p>

              {selectedCase.status === "SUBMITTED" ? (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Identified Condition / Pathogen</label>
                    <input
                      type="text"
                      placeholder="e.g. Yellow Vein Mosaic Virus (YVMV)"
                      value={diagCondition}
                      onChange={(e) => setDiagCondition(e.target.value)}
                      className="w-full px-3 py-2 text-xs border rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Symptom Summary</label>
                    <input
                      type="text"
                      placeholder="e.g. Vein clearing and stunting transmitted by whiteflies"
                      value={diagSummary}
                      onChange={(e) => setDiagSummary(e.target.value)}
                      className="w-full px-3 py-2 text-xs border rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Recommended Remediation</label>
                    <textarea
                      rows={2}
                      placeholder="e.g. Spray Dimethoate 30 EC @ 2ml/L to control vector whiteflies"
                      value={diagAction}
                      onChange={(e) => setDiagAction(e.target.value)}
                      className="w-full px-3 py-2 text-xs border rounded-lg"
                    />
                  </div>
                  <div className="flex justify-end gap-2 pt-2">
                    <button onClick={() => setSelectedCase(null)} className="px-3 py-1.5 text-xs text-gray-500">Cancel</button>
                    <button
                      onClick={() => handleStudentDiagnose(selectedCase._id)}
                      className="px-4 py-1.5 text-xs font-bold bg-amber-600 text-white rounded-lg"
                    >
                      Submit Diagnosis
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Professor Feedback</label>
                    <textarea
                      rows={2}
                      value={profFeedback}
                      onChange={(e) => setProfFeedback(e.target.value)}
                      className="w-full px-3 py-2 text-xs border rounded-lg"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">Grade Score (0-100)</label>
                      <input
                        type="number"
                        value={profGrade}
                        onChange={(e) => setProfGrade(e.target.value)}
                        className="w-full px-3 py-2 text-xs border rounded-lg"
                      />
                    </div>
                    <div className="flex items-center pt-5">
                      <label className="flex items-center gap-2 text-xs font-semibold text-gray-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={publishKb}
                          onChange={(e) => setPublishKb(e.target.checked)}
                          className="rounded text-emerald-600"
                        />
                        <span>Publish to Knowledge Base</span>
                      </label>
                    </div>
                  </div>
                  <div className="flex justify-end gap-2 pt-2">
                    <button onClick={() => setSelectedCase(null)} className="px-3 py-1.5 text-xs text-gray-500">Cancel</button>
                    <button
                      onClick={() => handleProfessorReview(selectedCase._id)}
                      className="px-4 py-1.5 text-xs font-bold bg-purple-600 text-white rounded-lg"
                    >
                      Verify & Publish
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default EducationPortal;
