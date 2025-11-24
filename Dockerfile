# Use a lightweight Node.js image
FROM node:18-alpine

# Set working directory
WORKDIR /app

# Copy package files first to leverage Docker cache
COPY package*.json ./

# Install only production dependencies
RUN npm ci --only=production

# Copy the rest of the application code
COPY proxy.js ./

# Expose the port the app runs on
EXPOSE 3000

# Start the application
CMD ["node", "proxy.js"]
