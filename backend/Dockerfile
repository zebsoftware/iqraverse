FROM node:24-bookworm-slim
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates openssl python3 make g++ && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci --include=dev
COPY . .
# Prisma configuration requires a URL even for client generation; this
# placeholder is build-only and does not connect to a real database.
RUN DATABASE_URL=postgresql://build:build@localhost:5432/build npx prisma generate
ENV NODE_ENV=production
RUN chown -R node:node /app
USER node
CMD ["npm", "start"]
