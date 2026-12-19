export default {
  async fetch(request, env) {

    const url = new URL(request.url)

    // Handle both /image and /image/foldername
    if (url.pathname === "/image" || url.pathname.startsWith("/image/")) {
      return getRandomImage(env, url.pathname)
    }

    if (url.pathname === "/audio") {
      return getRandomAudio(env)
    }

    // UPLOAD ENDPOINT
    if (request.method === "POST" && url.pathname === "/upload") {
      return uploadImage(request, env)
    }

    return new Response("Use /image or /audio", { status: 200 })
  }
}


// RANDOM IMAGE
async function getRandomImage(env, pathname) {
  let targetPrefix = "Images/";
  let isSpecificFolder = false;

  // If the url has a specific folder like /image/krishna, extract the folder name
  if (pathname.startsWith("/image/") && pathname.length > 7) {
    // Remove any trailing slash just in case (e.g., /image/krishna/)
    const folderName = pathname.substring(7).replace(/\/+$/, "");
    if (folderName) {
      targetPrefix = `Images/${folderName}/`;
      isSpecificFolder = true;
    }
  }

  const list = await env.BHAKTI_BUCKET.list({
    prefix: targetPrefix
  });

  // Folders to exclude when calling the main /image endpoint (add any special folders here)
  const excludedPrefixes = [];

  const validObjects = list.objects.filter(obj => {
    // 1. Filter out directory objects themselves
    if (obj.key.endsWith('/')) return false;

    // 2. If NO specific folder was requested (/image), exclude any reserved folders
    if (!isSpecificFolder && excludedPrefixes.length > 0) {
      const isExcluded = excludedPrefixes.some(prefix => obj.key.startsWith(prefix));
      if (isExcluded) return false;
    }

    return true;
  });

  if (!validObjects.length) {
    return new Response(`No images found in ${targetPrefix}`, { status: 404 });
  }

  const randomIndex = Math.floor(Math.random() * validObjects.length);
  const randomFile = validObjects[randomIndex].key;

  const object = await env.BHAKTI_BUCKET.get(randomFile);

  if (!object) {
    return new Response("Image not found", { status: 404 });
  }

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("etag", object.httpEtag);

  return new Response(object.body, { headers });
}

// RANDOM AUDIO (WITH NAME HEADER)
async function getRandomAudio(env) {

  const list = await env.BHAKTI_BUCKET.list({
    prefix: "Audios/"
  });

  const validAudios = list.objects.filter(obj => !obj.key.endsWith("/"));

  if (!validAudios.length) {
    return new Response("No audios found", { status: 404 });
  }

  const randomIndex = Math.floor(Math.random() * validAudios.length);
  const randomFile = validAudios[randomIndex].key;

  const object = await env.BHAKTI_BUCKET.get(randomFile);

  if (!object) {
    return new Response("Audio not found", { status: 404 });
  }

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("etag", object.httpEtag);

  // Extract filename
  const fileName = randomFile.replace("Audios/", "");

  // Send audio name to client
  headers.set("x-audio-name", fileName);

  return new Response(object.body, { headers });
}

// UPLOAD IMAGE
async function uploadImage(request, env) {
  const folder = request.headers.get("x-folder") || "more";
  const filename = request.headers.get("x-filename");

  if (!filename) {
    return new Response("Missing x-filename header", { status: 400 });
  }

  const key = `Images/${folder}/${filename}`;

  try {
    await env.BHAKTI_BUCKET.put(key, request.body);
    return new Response(`Successfully uploaded to ${key}`, { status: 200 });
  } catch (error) {
    return new Response(`Upload failed: ${error.message}`, { status: 500 });
  }
}
