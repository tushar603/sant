const mongoose = require("mongoose");

const commentSchema = new mongoose.Schema({
    saint: { type: mongoose.Schema.Types.ObjectId, ref: "Saint", required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    userName: String,
    text: { type: String, required: true }
}, { timestamps: true });

module.exports = mongoose.model("Comment", commentSchema);
