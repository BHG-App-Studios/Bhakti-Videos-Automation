const admin = require("firebase-admin");

admin.initializeApp({
  credential: admin.credential.cert({
    projectId: process.env.FIREBASE_PROJECT_ID,
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
    // The replace helps handle newlines properly if passed via standard env vars
    privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n"),
  }),
});

const db = admin.firestore();
const timestamp = parseInt(process.env.TIMESTAMP);
const baseKey = process.env.BASE_KEY;
const hlsPrefix = process.env.HLS_PREFIX;
const workerDomain = "https://bhakti-app.iemgurpreets.workers.dev";

const newPost = {
  brandedVideo: `${workerDomain}?filename=${hlsPrefix}/branded/branded.mp4`,
  caption: "",
  hlsUrl: `${workerDomain}?filename=${hlsPrefix}/index.m3u8`,
  imageUrl: `${workerDomain}?filename=${baseKey}.mp4`,
  likeCount: 0,
  mediaType: "Video",
  postedBy: "A94Br49b2pVpjAsVRRh5L7EPih53",
  publicHlsId: hlsPrefix,
  publicId: `${baseKey}.mp4`,
  publicThumbnailId: `Videos-Thumbnail/bot_${timestamp}.jpg`,
  shareCount: 0,
  thumbnailUrl: `${workerDomain}?filename=Videos-Thumbnail/bot_${timestamp}.jpg`,
  timestamp: timestamp,
  userName: "bhakti",
  userProfileImage: "https://bhakti-app.iemgurpreets.workers.dev?filename=Profile-Images/profile_A94Br49b2pVpjAsVRRh5L7EPih53_1797511030246.jpg",
  videoResolution: "720p"
};

async function publish() {
  try {
    const docRef = await db.collection("posts").add(newPost);
    await docRef.update({ postId: docRef.id });

    // Safely increment postsUploaded (+1) on the author's profileStats
    const statsRef = db
      .collection("users")
      .doc(newPost.postedBy)
      .collection("userStats")
      .doc("profileStats");

    await statsRef.set(
      { postsUploaded: admin.firestore.FieldValue.increment(1) },
      { merge: true }
    );

    console.log("✅ Successfully published to posts & incremented postsUploaded! Post ID:", docRef.id);
  } catch (error) {
    console.error("❌ Error publishing to Firestore:", error);
    process.exit(1);
  }
}

publish();
