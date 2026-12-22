# UstaTap

UstaTap — admin idarəetməsi, birdəfəlik və ləğv edilə bilən dəvət kodları (Invite Code), OTP təsdiqi və xidmət sorğularını əhatə edən veb platformadır.

## Nə ilə yazılıb
- Frontend: React, Vite, Tailwind CSS, Nginx (Docker)
- Backend: Node.js, Express, PostgreSQL, Argon2id, OTP
- İnfrastruktur: Docker, Docker Compose, 2-VM arxitektura

## Arxitektura (2-VM)
- 1-ci VM: Frontend və Backend konteynerləri (`docker-compose.yml`)
- 2-ci VM: PostgreSQL bazası (`192.168.68.130:5432`)

## Necə işə salınır
1. Repozitoriyanı klonla: `git clone <REPO_URL>`
2. `.env.example` faylından `.env` yarat: `cp .env.example .env`
3. Konteynerləri başlat: `docker compose up -d --build`

## Kim nə edib
- Aqshin Bayramov: Docker, compose, deployment və repo hazırlığı
- Ferda Qumashzade: Backend/Frontend funksionallığı ve testler
