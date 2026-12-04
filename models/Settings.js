import mongoose from 'mongoose';

const SettingsSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      default: 'global',
      unique: true,
    },
    publicChatEnabled: {
      type: Boolean,
      default: true,
      required: true,
    },
    updatedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    versionKey: false,
  }
);

const Settings = mongoose.models.Settings || mongoose.model('Settings', SettingsSchema);

export async function getChatSettings() {
  let settings = await Settings.findOne({ key: 'global' }).lean();
  if (!settings) {
    settings = await Settings.create({ key: 'global', publicChatEnabled: true });
    settings = settings.toObject();
  }
  return settings;
}

export default Settings;

