require('events').EventEmitter.defaultMaxListeners = 15; 
const mongoose = require('mongoose');
const plm = require('passport-local-mongoose');



const userSchema = new mongoose.Schema({
  username: {
    type: 'string',
    required: true,
    unique: true,
    
  },
  password: {
    type: 'string',
  },
  posts: [{
    type : mongoose.Schema.Types.ObjectId,
    ref: 'Post',
  }],

  dp:{
    type: 'string',
  },
  email:{
    type: 'string',
    required: true,
    unique: true,
   
  },
  fullname : {
    type: 'string',
  },
  // Ticked on the Cash page: this person takes or pays cash at the counter
  cashHolder: { type: Boolean, default: false },
});

userSchema.plugin(plm);
module.exports = mongoose.model('User', userSchema);
