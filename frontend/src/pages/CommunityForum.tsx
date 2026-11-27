import React, { useState, useEffect } from "react";
import Navbar from "../components/Navbar";
import { useAuth } from "../hooks/useAuth";
import axios from "axios";

interface ForumPost {
  _id: string;
  title: string;
  content: string;
  cropTag: string;
  category: string;
  authorId?: { fullName: string; role: string };
  upvotes?: string[];
  answers?: any[];
  moderationStatus: string;
  createdAt: string;
}

const CommunityForum: React.FC = () => {
  const { user } = useAuth();
  const [posts, setPosts] = useState<ForumPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [cropFilter, setCropFilter] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  // Post Question State
  const [showPostModal, setShowPostModal] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newContent, setNewContent] = useState("");
  const [newCropTag, setNewCropTag] = useState("Cotton");
  const [newCategory, setNewCategory] = useState("PEST_CONTROL");

  // Reply State
  const [replyPostId, setReplyPostId] = useState<string | null>(null);
  const [replyContent, setReplyContent] = useState("");

  const [notice, setNotice] = useState<string | null>(null);

  const fetchPosts = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem("token");
      const params: any = {};
      if (categoryFilter !== "ALL") params.category = categoryFilter;
      if (cropFilter) params.cropTag = cropFilter;
      if (searchQuery) params.search = searchQuery;

      const res = await axios.get("http://localhost:4000/api/v1/forum", {
        headers: { Authorization: `Bearer ${token}` },
        params,
      });

      if (res.data?.success) {
        setPosts(res.data.data.posts || []);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPosts();
  }, [categoryFilter, cropFilter]);

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle || !newContent) return;

    try {
      setNotice(null);
      const token = localStorage.getItem("token");

      const res = await axios.post(
        "http://localhost:4000/api/v1/forum",
        {
          title: newTitle,
          content: newContent,
          cropTag: newCropTag,
          category: newCategory,
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (res.data?.success) {
        setNotice("✅ Discussion thread posted to community forum!");
        setShowPostModal(false);
        setNewTitle("");
        setNewContent("");
        fetchPosts();
      }
    } catch (err: any) {
      setNotice(`❌ Failed to post: ${err.response?.data?.error?.message || err.message}`);
    }
  };

  const handleReplySubmit = async (postId: string) => {
    if (!replyContent.trim()) return;

    try {
      setNotice(null);
      const token = localStorage.getItem("token");

      const res = await axios.post(
        `http://localhost:4000/api/v1/forum/${postId}/answers`,
        { content: replyContent },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (res.data?.success) {
        setNotice("✅ Your response has been added to the discussion!");
        setReplyPostId(null);
        setReplyContent("");
        fetchPosts();
      }
    } catch (err: any) {
      setNotice(`❌ Failed to reply: ${err.response?.data?.error?.message || err.message}`);
    }
  };

  const handleToggleUpvote = async (postId: string) => {
    try {
      const token = localStorage.getItem("token");
      await axios.post(
        `http://localhost:4000/api/v1/forum/${postId}/upvote`,
        {},
        { headers: { Authorization: `Bearer ${token}` } }
      );
      fetchPosts();
    } catch (err) {
      console.error(err);
    }
  };

  const handleReportPost = async (postId: string) => {
    const reason = window.prompt("Please state the reason for reporting this post (e.g. Spam, Policy Violation):");
    if (!reason) return;

    try {
      const token = localStorage.getItem("token");
      const res = await axios.post(
        `http://localhost:4000/api/v1/forum/${postId}/report`,
        { reason },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.data?.success) {
        alert("Report submitted for moderation review.");
        fetchPosts();
      }
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Navbar />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
              <span>💬</span> Agro-Community Q&A Forum
            </h1>
            <p className="text-sm text-gray-500 mt-1">
              Ask questions, discuss crop challenges, and receive verified answers from agronomists and peer farmers.
            </p>
          </div>

          <button
            onClick={() => setShowPostModal(true)}
            className="px-4 py-2 text-sm font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm flex items-center gap-2 self-start md:self-auto"
          >
            <span>➕ Ask a Question</span>
          </button>
        </div>

        {notice && (
          <div className="mb-6 p-4 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 flex items-center justify-between">
            <span>{notice}</span>
            <button onClick={() => setNotice(null)} className="text-emerald-600 font-bold">✕</button>
          </div>
        )}

        {/* Filter Controls */}
        <div className="flex flex-col md:flex-row items-center justify-between gap-4 bg-white p-4 rounded-xl border border-gray-200 shadow-sm mb-6">
          <div className="flex items-center gap-2 overflow-x-auto w-full md:w-auto pb-2 md:pb-0">
            {["ALL", "PEST_CONTROL", "SOIL_FERTILITY", "IRRIGATION", "EQUIPMENT", "MARKET_PRICES", "GENERAL_FARMING"].map((cat) => (
              <button
                key={cat}
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                  categoryFilter === cat
                    ? "bg-emerald-700 text-white shadow-sm"
                    : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                }`}
              >
                {cat.replace("_", " ")}
              </button>
            ))}
          </div>

          <div className="w-full md:w-72 flex items-center gap-2">
            <input
              type="text"
              placeholder="Search discussions..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && fetchPosts()}
              className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            <button
              onClick={fetchPosts}
              className="px-3 py-2 text-xs bg-emerald-600 text-white rounded-lg font-medium hover:bg-emerald-700"
            >
              Search
            </button>
          </div>
        </div>

        {/* Post Feed */}
        {loading ? (
          <div className="text-center py-20 text-gray-400">Loading community discussions...</div>
        ) : posts.length === 0 ? (
          <div className="text-center py-20 bg-white rounded-xl border border-dashed border-gray-300">
            <span className="text-4xl">💬</span>
            <p className="mt-3 text-sm text-gray-500">No discussion threads found in this category.</p>
          </div>
        ) : (
          <div className="space-y-6">
            {posts.map((post) => (
              <div key={post._id} className="bg-white rounded-xl border border-gray-200 shadow-sm p-6">
                <div className="flex items-center justify-between text-xs mb-3">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-100">
                      {post.cropTag}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-gray-100 text-gray-600 font-medium">
                      {post.category?.replace("_", " ")}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-gray-400 text-[11px]">
                    <span>Posted by {post.authorId?.fullName || "Farmer"} ({post.authorId?.role || "FARMER"})</span>
                    <span>• {new Date(post.createdAt).toLocaleDateString()}</span>
                  </div>
                </div>

                <h3 className="font-bold text-gray-900 text-base mb-2">{post.title}</h3>
                <p className="text-xs text-gray-700 whitespace-pre-wrap leading-relaxed">{post.content}</p>

                {/* Answers Section */}
                {post.answers && post.answers.length > 0 && (
                  <div className="mt-6 pt-4 border-t border-gray-100 space-y-3">
                    <span className="text-xs font-bold text-gray-700 uppercase tracking-wider">
                      {post.answers.length} Answer(s)
                    </span>

                    {post.answers.map((ans: any, idx: number) => (
                      <div
                        key={idx}
                        className={`p-4 rounded-xl text-xs ${
                          ans.isExpertVerified
                            ? "bg-emerald-50/70 border border-emerald-200"
                            : "bg-gray-50 border border-gray-100"
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1.5">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-gray-900">
                              {ans.authorId?.fullName || "Community Member"}
                            </span>
                            <span className="text-[10px] text-gray-500 font-mono">({ans.authorRole})</span>
                            {ans.isExpertVerified && (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-600 text-white">
                                ✓ Verified Expert Solution
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] text-gray-400">
                            {new Date(ans.createdAt).toLocaleDateString()}
                          </span>
                        </div>
                        <p className="text-gray-700 leading-normal">{ans.content}</p>
                      </div>
                    ))}
                  </div>
                )}

                {/* Reply Form */}
                {replyPostId === post._id && (
                  <div className="mt-4 p-4 bg-gray-50 rounded-xl border border-gray-200">
                    <textarea
                      rows={2}
                      placeholder="Write your recommendation or solution..."
                      value={replyContent}
                      onChange={(e) => setReplyContent(e.target.value)}
                      className="w-full px-3 py-2 text-xs border rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500"
                    />
                    <div className="flex justify-end gap-2 mt-2">
                      <button
                        onClick={() => setReplyPostId(null)}
                        className="px-3 py-1 text-xs text-gray-500"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={() => handleReplySubmit(post._id)}
                        className="px-4 py-1 text-xs font-bold bg-emerald-600 text-white rounded-lg"
                      >
                        Submit Response
                      </button>
                    </div>
                  </div>
                )}

                {/* Action Bar */}
                <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-4">
                    <button
                      onClick={() => handleToggleUpvote(post._id)}
                      className="flex items-center gap-1.5 text-gray-600 hover:text-emerald-700 font-medium"
                    >
                      <span>👍</span>
                      <span>{post.upvotes?.length || 0} Upvotes</span>
                    </button>

                    <button
                      onClick={() => setReplyPostId(post._id)}
                      className="text-emerald-700 font-semibold hover:underline"
                    >
                      💬 Reply to Thread
                    </button>
                  </div>

                  <button
                    onClick={() => handleReportPost(post._id)}
                    className="text-gray-400 hover:text-rose-600 text-[11px]"
                  >
                    🚩 Report Abuse
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Create Post Modal */}
        {showPostModal && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
            <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl p-6">
              <h3 className="font-bold text-base text-gray-900 mb-4">Ask a Farming Question</h3>
              <form onSubmit={handleCreatePost} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Question Title</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. How to manage yellow stem borer in Basmati rice?"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    className="w-full px-3 py-2 text-xs border rounded-lg"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Crop Tag</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Rice, Cotton, Tomato"
                      value={newCropTag}
                      onChange={(e) => setNewCropTag(e.target.value)}
                      className="w-full px-3 py-2 text-xs border rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Category</label>
                    <select
                      value={newCategory}
                      onChange={(e) => setNewCategory(e.target.value)}
                      className="w-full px-3 py-2 text-xs border rounded-lg"
                    >
                      <option value="PEST_CONTROL">Pest Control</option>
                      <option value="SOIL_FERTILITY">Soil Fertility</option>
                      <option value="IRRIGATION">Irrigation</option>
                      <option value="EQUIPMENT">Equipment</option>
                      <option value="MARKET_PRICES">Market Prices</option>
                      <option value="GENERAL_FARMING">General Farming</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Detailed Description</label>
                  <textarea
                    rows={4}
                    required
                    placeholder="Describe crop stage, observed damage, weather conditions..."
                    value={newContent}
                    onChange={(e) => setNewContent(e.target.value)}
                    className="w-full px-3 py-2 text-xs border rounded-lg"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setShowPostModal(false)} className="px-3 py-1.5 text-xs text-gray-500">Cancel</button>
                  <button type="submit" className="px-4 py-1.5 text-xs font-bold bg-emerald-600 text-white rounded-lg">Post Question</button>
                </div>
              </form>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default CommunityForum;
