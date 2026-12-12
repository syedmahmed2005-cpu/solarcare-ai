import Notification from '../models/Notification.js';
import User from '../models/User.js';

export function createInAppNotification({ userId, type, title, text, link, payload = {} }) {
  if (!userId) return Promise.resolve(null);
  return Notification.create({
    user: userId,
    channel: 'in_app',
    type,
    text,
    payload: { ...payload, title, link },
    status: 'sent',
  }).catch((error) => {
    console.warn(`[notifications] could not create ${type}: ${error.message}`);
    return null;
  });
}

export async function notifyAdmins(input) {
  const admins = await User.find({ role: 'admin', isActive: true }, '_id').lean();
  return Promise.all(admins.map((admin) => createInAppNotification({ ...input, userId: admin._id })));
}
