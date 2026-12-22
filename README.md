# UstaTAP — Müasir Usta və Məişət Problemləri Platforması

UstaTAP insanların gündəlik qarşılaşdıqları məişət, santexnika, elektrik, kombi, avtomobil, mebel və elektronika problemlərini foto/video ilə paylaşa bildiyi, peşəkar ustaların isə portfellərini təqdim edib müştərilərə təklif verə bildiyi tam işlək veb-platformadır.

## Arxitektura (2 VM + Cloudflare)
- **VM1 (App Server - Ubuntu):** Docker & Docker Compose. `frontend` (Nginx, port 80) və `backend` (Node.js/Express, daxili port 5000).
- **VM2 (Database Server - Ubuntu):** PostgreSQL 16 verilənlər bazası.
- **Cloudflare:** Domenin DNS A qeydi VM1-in ictimai IP ünvanına yönləndirilir, SSL/TLS (Flexible və ya Full) aktiv edilir.

---

## Addım 1: VM2-də (Database Server) PostgreSQL Quraşdırılması

1. PostgreSQL quraşdırın:
   ```bash
   sudo apt update && sudo apt install -y postgresql postgresql-contrib