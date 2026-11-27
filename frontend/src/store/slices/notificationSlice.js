import { createSlice } from '@reduxjs/toolkit';

const notificationSlice = createSlice({
  name: 'notifications',
  initialState: { items: [], unreadCount: 0 },
  reducers: {
    addNotification: (state, action) => {
      const exists = action.payload?._id && state.items.some((n) => n._id === action.payload._id);
      if (!exists) {
        state.items.unshift(action.payload);
        state.unreadCount += 1;
      }
    },
    markAllRead: (state) => {
      state.items.forEach((n) => {
        n.read = true;
        n.isRead = true;
      });
      state.unreadCount = 0;
    },
    setNotifications: (state, action) => {
      state.items = action.payload;
      state.unreadCount = action.payload.filter((n) => !n.read && !n.isRead).length;
    },
  },
});

export const { addNotification, markAllRead, setNotifications } = notificationSlice.actions;
export default notificationSlice.reducer;
