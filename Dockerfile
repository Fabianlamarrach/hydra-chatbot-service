FROM node:20-alpine AS base
WORKDIR /app

# Install dependencies
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev

# Copy source
COPY src ./src
COPY widget ./widget

ENV NODE_ENV=production
EXPOSE 3000

CMD ["node", "src/index.js"]
