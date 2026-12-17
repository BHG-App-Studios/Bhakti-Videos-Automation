FROM node:20-slim

# Install ffmpeg and curl
RUN apt-get update && \
    apt-get install -y ffmpeg curl && \
    rm -rf /var/lib/apt/lists/*

# Set working directory
WORKDIR /app

# Install Node dependencies
COPY package.json package-lock.json* ./
RUN npm install

# Copy the rest of the files (including script.sh, publish-cloudflare.js, and logo.png)
COPY . .

# Make the shell script executable
RUN chmod +x script.sh

# Run the script when the container starts
CMD ["./script.sh"]
