const express = require("express");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const cookieParser = require("cookie-parser");
const Saint = require("./models/saint");
const User = require("./models/user");
const Comment = require("./models/comment");
const multer = require("multer");

const app = express();
const JWT_SECRET = "santPortalJWTSecret2024";

// MongoDB connection
mongoose.connect("mongodb://127.0.0.1:27017/santDB")
.then(() => console.log("MongoDB Connected Successfully"))
.catch((err) => console.log(err));

// Middlewares
app.set("view engine", "ejs");
app.use(express.static("public"));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(cookieParser());

// Admin JWT Middleware
function verifyToken(req, res, next) {
    const token = req.cookies.token;
    if (!token) return res.redirect("/login");
    try {
        req.admin = jwt.verify(token, JWT_SECRET);
        next();
    } catch (err) {
        res.redirect("/login");
    }
}

// User JWT Middleware
function verifyUser(req, res, next) {
    const token = req.cookies.userToken;
    if (!token) return res.redirect("/user/login");
    try {
        req.user = jwt.verify(token, JWT_SECRET);
        next();
    } catch (err) {
        res.redirect("/user/login");
    }
}

// Optional user middleware - attaches user if logged in, doesn't block
function attachUser(req, res, next) {
    const token = req.cookies.userToken;
    if (token) {
        try { req.user = jwt.verify(token, JWT_SECRET); } catch (e) {}
    }
    next();
}

const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        cb(null, "public/images");
    },
    filename: function (req, file, cb) {
        cb(null, Date.now() + "-" + file.originalname);
    }
});

const upload = multer({ storage: storage });


// Home Route
app.get("/", attachUser, async (req, res) => {
    const saints = await Saint.find();
    res.render("index", { saints, user: req.user || null });
});

// Saint Detail Route
app.get("/saint/:id", attachUser, async (req, res) => {
    try {
        const saint = await Saint.findById(req.params.id);
        if (!saint) return res.redirect("/");
        const comments = await Comment.find({ saint: saint._id }).sort({ createdAt: -1 });
        let isBookmarked = false;
        if (req.user) {
            const u = await User.findById(req.user.id);
            isBookmarked = u && u.bookmarks.some(b => b.toString() === saint._id.toString());
        }
        res.render("saint-detail", { saint, comments, user: req.user || null, isBookmarked });
    } catch (err) {
        res.redirect("/");
    }
});

// ── USER ROUTES ──

// Register page
app.get("/user/register", (req, res) => res.render("register", { error: null }));

// Register POST
app.post("/user/register", async (req, res) => {
    try {
        const { name, email, password } = req.body;
        const existing = await User.findOne({ email });
        if (existing) return res.render("register", { error: "Email already registered" });
        const hashed = await bcrypt.hash(password, 10);
        await new User({ name, email, password: hashed }).save();
        res.redirect("/user/login");
    } catch (err) {
        res.render("register", { error: "Something went wrong" });
    }
});

// User Login page
app.get("/user/login", (req, res) => res.render("user-login", { error: null }));

// User Login POST
app.post("/user/login", async (req, res) => {
    try {
        const { email, password } = req.body;
        const user = await User.findOne({ email });
        if (!user) return res.render("user-login", { error: "Email not found" });
        const match = await bcrypt.compare(password, user.password);
        if (!match) return res.render("user-login", { error: "Incorrect password" });
        const token = jwt.sign({ id: user._id, name: user.name, email: user.email }, JWT_SECRET, { expiresIn: "7d" });
        res.cookie("userToken", token, { httpOnly: true, maxAge: 7 * 24 * 3600000 });
        res.redirect("/");
    } catch (err) {
        res.render("user-login", { error: "Something went wrong" });
    }
});

// User Logout
app.get("/user/logout", (req, res) => {
    res.clearCookie("userToken");
    res.redirect("/");
});

// User Profile
app.get("/user/profile", verifyUser, async (req, res) => {
    const user = await User.findById(req.user.id).populate("bookmarks");
    const comments = await Comment.find({ user: req.user.id }).populate("saint", "name").sort({ createdAt: -1 });
    res.render("profile", { user, comments });
});

// Bookmark toggle
app.post("/user/bookmark/:saintId", verifyUser, async (req, res) => {
    const user = await User.findById(req.user.id);
    const saintId = req.params.saintId;
    const idx = user.bookmarks.findIndex(b => b.toString() === saintId);
    if (idx === -1) user.bookmarks.push(saintId);
    else user.bookmarks.splice(idx, 1);
    await user.save();
    res.redirect("/saint/" + saintId);
});

// Post comment
app.post("/user/comment/:saintId", verifyUser, async (req, res) => {
    const { text } = req.body;
    if (text && text.trim()) {
        await new Comment({ saint: req.params.saintId, user: req.user.id, userName: req.user.name, text: text.trim() }).save();
    }
    res.redirect("/saint/" + req.params.saintId);
});

// Delete comment
app.post("/user/comment/delete/:commentId", verifyUser, async (req, res) => {
    const comment = await Comment.findById(req.params.commentId);
    if (comment && comment.user.toString() === req.user.id) {
        await Comment.findByIdAndDelete(req.params.commentId);
    }
    res.redirect("/saint/" + comment.saint);
});

// Dashboard Route
app.get("/dashboard", async (req, res) => {
    try {
        const saints = await Saint.find();
        const regions = {};
        saints.forEach(s => {
            const r = s.region || "Other";
            if (!regions[r]) regions[r] = [];
            regions[r].push(s);
        });
        res.render("dashboard", { saints, regions });
    } catch (err) {
        console.error(err);
        res.status(500).send("Error loading dashboard");
    }
});

// Login Page
app.get("/login", (req, res) => {
    res.render("login");
});

// Login POST
app.post("/login", (req, res) => {
    const { username, password } = req.body;

    if (username === "admin" && password === "1234") {
        const token = jwt.sign({ username: "admin" }, JWT_SECRET, { expiresIn: "1h" });
        res.cookie("token", token, { httpOnly: true, maxAge: 3600000 });
        res.redirect("/admin");
    } else {
        res.send("Invalid Credentials");
    }
});

// Admin Panel (Protected)
app.get("/admin", verifyToken, (req, res) => {
    res.render("admin");
});

// Logout
app.get("/logout", (req, res) => {
    res.clearCookie("token");
    res.redirect("/login");
});

app.post("/admin/add-saint", verifyToken, upload.single("image"), async (req, res) => {

    const newSaint = new Saint({
        name: req.body.name,
        nameMarathi: req.body.nameMarathi,
        birthYear: req.body.birthYear,
        birthPlace: req.body.birthPlace,
        birthPlaceMarathi: req.body.birthPlaceMarathi,
        godFollowed: req.body.godFollowed,
        godFollowedMarathi: req.body.godFollowedMarathi,
        history: req.body.history,
        historyMarathi: req.body.historyMarathi,
        literature: req.body.literature,
        literatureMarathi: req.body.literatureMarathi,
        mantra: req.body.mantra,
        stotra: req.body.stotra,
        audio: req.body.audio,
        image: req.body.image,
        mapLocation: req.body.mapLocation,
        region: req.body.region
    });

    await newSaint.save();

    res.redirect("/");
});

// Edit Saint (Protected)
app.get("/admin/edit/:id", verifyToken, async (req, res) => {
    const saint = await Saint.findById(req.params.id);
    res.render("edit-saint", { saint });
});

app.post("/admin/edit/:id", verifyToken, async (req, res) => {
    await Saint.findByIdAndUpdate(req.params.id, {
        name: req.body.name,
        nameMarathi: req.body.nameMarathi,
        birthYear: req.body.birthYear,
        birthPlace: req.body.birthPlace,
        birthPlaceMarathi: req.body.birthPlaceMarathi,
        godFollowed: req.body.godFollowed,
        godFollowedMarathi: req.body.godFollowedMarathi,
        history: req.body.history,
        historyMarathi: req.body.historyMarathi,
        literature: req.body.literature,
        literatureMarathi: req.body.literatureMarathi,
        mantra: req.body.mantra,
        stotra: req.body.stotra,
        audio: req.body.audio,
        image: req.body.image,
        mapLocation: req.body.mapLocation,
        region: req.body.region
    });
    res.redirect("/admin/saints");
});

// List all users in admin (Protected)
app.get("/admin/users", verifyToken, async (req, res) => {
    const users = await User.find().sort({ createdAt: -1 });
    const comments = await Comment.find().populate("saint", "name");
    const commentsByUser = {};
    comments.forEach(c => {
        const uid = c.user.toString();
        if (!commentsByUser[uid]) commentsByUser[uid] = [];
        commentsByUser[uid].push(c);
    });
    res.render("admin-users", { users, commentsByUser });
});

// List all saints in admin (Protected)
app.get("/admin/saints", verifyToken, async (req, res) => {
    const saints = await Saint.find().select('name birthPlace region');
    res.render("admin-saints", { saints });
});

// ALWAYS KEEP THIS AT BOTTOM
app.listen(3000, () => {
    console.log("Server running on port 3000");
});