FROM node:22-alpine

WORKDIR /app

# Install dependencies first (cached layer)
COPY package.json ./
RUN npm install --omit=dev

# Copy source and build
COPY tsconfig.json ./
COPY src/ ./src/
RUN npm run build

# MCP servers communicate via stdio — no PORT needed
CMD ["node", "dist/index.js"]
