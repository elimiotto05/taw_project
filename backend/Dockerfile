# Stage 1: compile TypeScript into JavaScript.
FROM node:22-alpine AS build
WORKDIR /app
# We copy the package files first: Docker reuses the cached layer with the
# libraries until these two files change, so the next builds are faster.
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# Stage 2: the final image has only what is needed to run the server.
FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
COPY database ./database
# Run as the normal user "node" instead of root.
RUN mkdir uploads && chown node:node uploads
USER node
EXPOSE 3000
CMD ["node", "dist/server.js"]
