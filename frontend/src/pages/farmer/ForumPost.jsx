import { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import api from '../../api/axios';
import { FaArrowLeft, FaThumbsUp, FaComment, FaUserCircle } from 'react-icons/fa';
import toast from 'react-hot-toast';
import { formatDistanceToNow, format } from 'date-fns';

export default function ForumPost() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useSelector(s => s.auth);
  const [post, setPost] = useState(null);
  const [comment, setComment] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const safeFormatDate = (dateVal, pattern = 'MMM dd, yyyy • hh:mm a') => {
    try {
      if (!dateVal) return 'Recent';
      const d = new Date(dateVal);
      return isNaN(d.getTime()) ? 'Recent' : format(d, pattern);
    } catch {
      return 'Recent';
    }
  };

  const safeFormatDistance = (dateVal) => {
    try {
      if (!dateVal) return 'just now';
      const d = new Date(dateVal);
      return isNaN(d.getTime()) ? 'just now' : formatDistanceToNow(d);
    } catch {
      return 'just now';
    }
  };

  useEffect(() => {
    fetchPost();
  }, [id]);

  const fetchPost = async () => {
    try {
      const { data } = await api.get(`/forum/${id}`);
      setPost(data.post || data.data || data);
    } catch (err) {
      toast.error('Post not found');
      navigate('/farmer/forum');
    } finally {
      setLoading(false);
    }
  };

  const handleLike = async () => {
    try {
      const { data } = await api.put(`/forum/${id}/like`);
      const currentLikes = post.likes || post.upvotes || [];
      const userId = user?._id || user?.id;
      const likes = currentLikes.includes(userId) ? currentLikes.filter(uid => uid !== userId) : [...currentLikes, userId];
      setPost({ ...post, likes, upvotes: likes });
    } catch (err) {
      toast.error('Error liking post');
    }
  };

  const handleComment = async (e) => {
    e.preventDefault();
    if (!comment.trim()) return;
    setSubmitting(true);
    try {
      const { data } = await api.post(`/forum/${id}/comment`, { content: comment });
      const updatedComments = data.comments || data.answers || post.comments || post.answers || [];
      setPost({ ...post, comments: updatedComments, answers: updatedComments });
      setComment('');
      toast.success('Comment added');
    } catch (err) {
      toast.error('Failed to add comment');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <div className="spinner-wrap"><div className="spinner"></div></div>;
  if (!post) return null;

  const postLikes = post.likes || post.upvotes || [];
  const postComments = post.comments || post.answers || [];
  const authorName = post.author?.name || post.authorId?.fullName || post.author?.fullName || 'Farmer';
  const authorRole = post.author?.role || post.authorId?.role || 'Farmer';
  const authorImage = post.author?.profileImage || post.authorId?.profileImage || 'https://via.placeholder.com/50';
  const userId = user?._id || user?.id;

  return (
    <div className="fade-in max-w-4xl mx-auto">
      <Link to="/farmer/forum" className="btn btn-outline btn-sm mb-6 w-fit"><FaArrowLeft /> Back to Discussions</Link>
      
      {/* Main Post */}
      <div className="card p-8 mb-6 border-t-4 border-t-primary">
        <div className="flex items-center gap-3 mb-6">
          <img src={authorImage} alt="" className="avatar" />
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-lg">{authorName}</span>
              <span className="badge badge-gray text-[10px] capitalize">{authorRole}</span>
            </div>
            <p className="text-xs text-text-muted">{safeFormatDate(post.createdAt)}</p>
          </div>
        </div>

        <h1 className="text-2xl font-bold mb-4">{post.title}</h1>
        <div className="text-text-primary leading-relaxed whitespace-pre-wrap mb-6 text-[15px]">
          {post.content}
        </div>
        
        {post.tags?.length > 0 && (
          <div className="flex gap-2 mb-6">
            {post.tags.map((tag, i) => <span key={i} className="text-xs text-primary-light bg-primary-glow px-2 py-1 rounded">#{tag}</span>)}
          </div>
        )}

        <div className="flex gap-4 text-sm font-bold border-t border-border pt-4">
          <button 
            className={`flex items-center gap-2 py-1 px-3 rounded hover:bg-bg-elevated transition ${postLikes.includes(userId) ? 'text-primary' : 'text-text-secondary'}`}
            onClick={handleLike}
          >
            <FaThumbsUp /> {postLikes.length} Likes
          </button>
          <div className="flex items-center gap-2 py-1 px-3 text-text-secondary">
            <FaComment /> {postComments.length} Comments
          </div>
        </div>
      </div>

      {/* Add Comment */}
      <div className="card mb-6">
        <form onSubmit={handleComment} className="flex gap-3">
          <img src={user?.profileImage || 'https://via.placeholder.com/40'} alt="" className="avatar avatar-sm hidden md:block" />
          <textarea 
            className="form-input flex-1 min-h-[60px]" 
            placeholder="Add to the discussion..." 
            value={comment} 
            onChange={e => setComment(e.target.value)}
            required
          ></textarea>
          <button type="submit" className="btn btn-primary self-end" disabled={submitting}>
            {submitting ? '...' : 'Reply'}
          </button>
        </form>
      </div>

      {/* Comments List */}
      <div className="space-y-4">
        {postComments.slice().reverse().map((c, idx) => {
          const cAuthorName = c.author?.name || c.authorId?.fullName || c.author?.fullName || 'User';
          const cAuthorImage = c.author?.profileImage || c.authorId?.profileImage;
          return (
            <div key={c._id || idx} className="p-4 bg-bg-elevated border border-border rounded-lg flex gap-3">
              {cAuthorImage ? (
                <img src={cAuthorImage} alt="" className="avatar avatar-sm" />
              ) : (
                <FaUserCircle className="text-3xl text-text-muted" />
              )}
              <div className="flex-1">
                <div className="flex items-baseline gap-2 mb-1">
                  <span className="font-semibold text-sm">{cAuthorName}</span>
                  <span className="text-[10px] text-text-muted">{safeFormatDistance(c.createdAt)} ago</span>
                </div>
                <p className="text-sm text-text-secondary whitespace-pre-wrap">{c.content}</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
