const mongoose = require('mongoose');
const currentUser = require('./currentUser');

const daybookSchema = new mongoose.Schema({
  daybookinandout: {
    type: String,
    required: true, // Add required or other constraints as needed
  },
  comment: {
    type: String,
    required: false, // Optional field
  },
  Dateandtimedaybook: {
    type: Date,
    required: false, // Add required or other constraints as needed
  },
  maker : {
    type: String,
    required: false, // Optional field
  },
  phone: { type: Boolean, default: () => currentUser.onPhone() },   // done on a phone or tablet: computers beep
});

// Keep the daybook to the last 3 months: MongoDB deletes each entry automatically
// 90 days after its Dateandtimedaybook (checked about once a minute by the database).
daybookSchema.index({ Dateandtimedaybook: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });

// The main things also show on everybody else's screen
daybookSchema.post('save', d => { require('./liveNotes').tell(d).catch(e => console.error('Live note:', e.message)); });

const Daybook = mongoose.model('Daybook', daybookSchema);

module.exports = Daybook;
