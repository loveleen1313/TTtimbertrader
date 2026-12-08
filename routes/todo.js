const mongoose = require('mongoose');
const by = { type: mongoose.Schema.Types.ObjectId, ref: 'User' };

// A step inside a task. Either person on the task can tick it off.
const subtaskSchema = new mongoose.Schema({
  text: { type: String, trim: true, required: true, maxlength: 300 },
  done: { type: Boolean, default: false },
  doneBy: by,
  doneAt: Date
});

// A message on a task, so the giver and the doer can pass information both ways.
const noteSchema = new mongoose.Schema({
  by,
  text: { type: String, trim: true, required: true, maxlength: 1000 },
  at: { type: Date, default: Date.now }
});

// What happened to the task, oldest first (given, started, waiting, done...).
const historySchema = new mongoose.Schema({
  by,
  text: { type: String, maxlength: 300 },
  at: { type: Date, default: Date.now }
}, { _id: false });

// A task one person gives to another, to themselves, or to everyone.
// Who can see it:
//   given to a person  -> the giver and that person
//   own task           -> only that person
//   given to everyone  -> everybody (forAll). Old tasks with nobody on them count as everyone's.
const todoSchema = new mongoose.Schema({
  name: { type: String, trim: true },          // the task title
  details: { type: String, trim: true, default: '' },

  // 1 = To do, 2 = In progress, 4 = Waiting (until waitUntil), 3 = Done
  work: { type: Number, default: 1 },

  assignedBy: { ...by, index: true },
  assignedTo: { ...by, index: true },
  forAll: { type: Boolean, default: false, index: true },

  priority: { type: String, enum: ['low', 'normal', 'high'], default: 'normal' },
  dueDate: Date,
  completedAt: Date,

  // Waiting: e.g. the client asked for 10 days to pay. When waitUntil passes it goes back to To do.
  waitUntil: Date,
  waitReason: { type: String, trim: true, maxlength: 200 },
  backFromWait: { type: Boolean, default: false },

  seenAt: Date,                                // when the person doing it first saw it

  tags: { type: [String], default: [] },       // lower-case labels like "bank", "home", "client"
  // Repeating task: when it is marked done, the next copy is made with the next due date
  repeat: { type: String, enum: ['', 'daily', 'weekdays', 'weekly', 'monthly'], default: '' },
  pinnedBy: [by],                              // people who pinned it to the top of their own list

  subtasks: [subtaskSchema],
  notes: [noteSchema],
  history: [historySchema]
}, { timestamps: true });

todoSchema.index({ work: 1, waitUntil: 1 });

const todo = mongoose.model('todo', todoSchema);

module.exports = todo;
