#!/bin/bash
set -e # Exit immediately if a command exits with a non-zero status

echo "🚀 Starting Video Generation Job..."

echo "📁 Creating folders..."
mkdir -p media/audio media/images segments output_hls output_mp4

echo "🎵 Downloading Random Audio & Setting Image Endpoint..."
curl -f -D headers.txt -L https://bhakti-media-bot.iemgurpreets.workers.dev/audio -o media/audio/audio.mp3

AUDIO_NAME=$(grep -i '^x-audio-name:' headers.txt | sed 's/x-audio-name: //I' | tr -d '\r')
AUDIO_NAME=${AUDIO_NAME%.mp3}

echo "Detected Bhajan: $AUDIO_NAME"

# Generate unique keys
export TIMESTAMP=$(date +%s%3N)
CLEAN_AUDIO_NAME=$(echo "$AUDIO_NAME" | sed -e 's/[^A-Za-z0-9._-]/_/g')
export BASE_KEY="Videos/bot_${TIMESTAMP}_${CLEAN_AUDIO_NAME}"
export HLS_PREFIX="hls/Videos_bot_${TIMESTAMP}_${CLEAN_AUDIO_NAME}"

# Keyword detection logic
LOWER_AUDIO_NAME=$(echo "$AUDIO_NAME" | tr '[:upper:]' '[:lower:]')
IMAGE_PATH="/image" # Default

if [[ "$LOWER_AUDIO_NAME" == *"shiv"* ]] || [[ "$LOWER_AUDIO_NAME" == *"mahadev"* ]] || [[ "$LOWER_AUDIO_NAME" == *"bhole"* ]] || [[ "$LOWER_AUDIO_NAME" == *"shankar"* ]] || [[ "$LOWER_AUDIO_NAME" == *"mahakal"* ]] || [[ "$LOWER_AUDIO_NAME" == *"shambhu"* ]]; then
  IMAGE_PATH="/image/shiv"
elif [[ "$LOWER_AUDIO_NAME" == *"hanuman"* ]] || [[ "$LOWER_AUDIO_NAME" == *"bajrang"* ]]; then
  IMAGE_PATH="/image/hanuman"
fi

export IMAGE_ENDPOINT="https://bhakti-media-bot.iemgurpreets.workers.dev${IMAGE_PATH}"
echo "Selected Image Endpoint: $IMAGE_ENDPOINT"

echo "⏱️ Getting Audio Duration..."
duration=$(ffprobe -i media/audio/audio.mp3 -show_entries format=duration -v quiet -of csv="p=0")
AUDIO_DURATION=${duration%.*}
echo "Duration: $AUDIO_DURATION seconds"

echo "🎞️ Generating Video Segments Dynamically..."
total=0
i=1
> segments/list.txt

BASE_SCALE="scale=720:1280:force_original_aspect_ratio=decrease,pad=720:1280:(ow-iw)/2:(oh-ih)/2"
EFFECT_0="zoompan=z='min(zoom+0.002,1.3)':d=300:s=720x1280"
EFFECT_1="zoompan=z='if(eq(on,1),1.3,zoom-0.002)':x='iw/2-(iw/zoom)/2':y='ih/2-(ih/zoom)/2':d=300:s=720x1280"
EFFECT_2="zoompan=z='1.2':x='if(eq(on,1),0,x+1.5)':y='ih/2-(ih/zoom)/2':d=300:s=720x1280"
EFFECT_3="zoompan=z='1.2':x='if(eq(on,1),iw-iw/zoom,x-1.5)':y='ih/2-(ih/zoom)/2':d=300:s=720x1280"

while [ $total -lt $AUDIO_DURATION ]
do
  dur=$((RANDOM % 2 + 4))
  RAND_NUM=$((RANDOM % 4))

  if [ $RAND_NUM -eq 0 ]; then SELECTED_EFFECT=$EFFECT_0;
  elif [ $RAND_NUM -eq 1 ]; then SELECTED_EFFECT=$EFFECT_1;
  elif [ $RAND_NUM -eq 2 ]; then SELECTED_EFFECT=$EFFECT_2;
  else SELECTED_EFFECT=$EFFECT_3; fi

  curl -f -L "$IMAGE_ENDPOINT" -o media/images/img$i.jpg
  ffmpeg -y -loop 1 -i media/images/img$i.jpg -vf "$BASE_SCALE,$SELECTED_EFFECT" -t $dur -c:v libx264 -crf 23 -preset fast -pix_fmt yuv420p segments/seg$i.mp4
  echo "file 'seg$i.mp4'" >> segments/list.txt

  total=$((total + dur))
  i=$((i + 1))
done

echo "✂️ Concatenating & Merging Audio..."
ffmpeg -f concat -safe 0 -i segments/list.txt -c copy segments/video.mp4
ffmpeg -y -i segments/video.mp4 -i media/audio/audio.mp3 -c:v copy -c:a aac -shortest final-video.mp4

echo "🖼️ Extracting Thumbnail..."
ffmpeg -y -i final-video.mp4 -vframes 1 -q:v 3 thumbnail.jpg

echo "📺 Converting to HLS & Creating Branded MP4..."
# 1. HLS Conversion
ffmpeg -y -i final-video.mp4 \
  -vf "scale='if(gt(iw,ih),min(1280,iw),-2)':'if(gt(ih,iw),min(1280,ih),-2)',fps=30" \
  -c:v libx264 -preset veryfast -crf 23 \
  -g 180 -keyint_min 180 -sc_threshold 0 \
  -c:a aac -b:a 128k \
  -hls_time 6 -hls_playlist_type vod -hls_list_size 0 \
  -hls_segment_filename "output_hls/index%03d.ts" \
  output_hls/index.m3u8

BASE_URL="https://bhakti-app.iemgurpreets.workers.dev?filename=$HLS_PREFIX"
sed -i "s|index|$BASE_URL/index|g" output_hls/index.m3u8

# 2. Branded MP4
ffmpeg -y -i final-video.mp4 -i logo.png \
  -filter_complex "[0:v]scale='if(gt(iw,ih),min(1280,iw),-2)':'if(gt(ih,iw),min(1280,ih),-2)'[v]; [1:v]scale=iw*0.17:-1[logo]; [v][logo]overlay=x=W-w-(W*0.03):y=H*0.03" \
  -c:v libx264 -preset veryfast -crf 23 -c:a aac -b:a 128k -movflags +faststart \
  output_mp4/branded.mp4

echo "☁️ Uploading Files to Cloudflare R2..."
curl -f -X POST -H "X-HLS-Secret: $HLS_SECRET" --data-binary @"thumbnail.jpg" "https://bhakti-app.iemgurpreets.workers.dev/hls/upload?key=Videos-Thumbnail/bot_${TIMESTAMP}.jpg"
curl -f -X POST -H "X-HLS-Secret: $HLS_SECRET" --data-binary @"final-video.mp4" "https://bhakti-app.iemgurpreets.workers.dev/hls/upload?key=$BASE_KEY.mp4"
curl -f -X POST -H "X-HLS-Secret: $HLS_SECRET" --data-binary @"output_mp4/branded.mp4" "https://bhakti-app.iemgurpreets.workers.dev/hls/upload?key=$HLS_PREFIX/branded/branded.mp4"

for file in output_hls/*; do
  curl -f -X POST -H "X-HLS-Secret: $HLS_SECRET" --data-binary @"$file" "https://bhakti-app.iemgurpreets.workers.dev/hls/upload?key=$HLS_PREFIX/$(basename "$file")"
done

echo "🔥 Publishing to Firestore..."
node publish-cloudflare.js

echo "✅ Job Complete!"
