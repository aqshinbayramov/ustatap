# Mərhələ 1: Vite React Build
FROM node:20-alpine AS builder

WORKDIR /app

COPY package*.json ./
RUN npm install

COPY . .
RUN npm run build

# Mərhələ 2: Nginx Production Server
FROM nginx:alpine

RUN rm /etc/nginx/conf.d/default.conf
COPY 00-realip.conf /etc/nginx/conf.d/00-realip.conf
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]