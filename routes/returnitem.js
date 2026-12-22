const mongoose = require('mongoose');
const nameCase = require('./nameCase');
const returnSchema = new mongoose.Schema({
    Itemname :{
        type: 'string',
        set: nameCase.itemNameCase,
    },
    comment :{
        type: 'string',
    },
    quantity:{
        type: Number,
    },
    returndateAt: {
        type: Date,
      
    },
    returndateActual: {
        type: Date, 
    },
    mtTick :{
        type: 'string',
    },
    ongoing: {
        type : mongoose.Schema.Types.ObjectId,
        ref: 'genearalout',
      },
        
    receipt: {
        type : mongoose.Schema.Types.ObjectId,
        ref: 'ttreceipt',
      },
    
});
module.exports = mongoose.model('returnitem', returnSchema);
