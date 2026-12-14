# DMonitoring.pro

DMonitoring is a monitoring platform for websites, servers, cloud services, and messenger or social accounts.

## Features

- Website and server uptime monitoring
- HTTP, HTTPS, ping, and SSL/domain status tracking
- Account availability and activity monitoring
- Email and messaging alerts
- Historical analytics and reports
- API integrations
- Global and internal monitoring

## Local Development

1. Copy the environment template:

```bash
cp .env.example .env
```

2. Start PostgreSQL:

```bash
docker run -d --name dmonitoring-postgres \
  -e POSTGRES_DB=dmonitoring \
  -e POSTGRES_USER=dmonitoring \
  -e POSTGRES_PASSWORD=dmonitoring \
  -p 5432:5432 postgres:16-alpine
```

3. Install dependencies, create the database, and seed the first administrator:

```bash
npm install
npx prisma migrate dev
npm run db:seed
npm run dev
```

Open `http://localhost:3000`.

The seed credentials are controlled by `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and `ADMIN_NAME` in `.env`.

## Scripts

- `npm run dev` - start the development server
- `npm run build` - create the production build
- `npm run lint` - run ESLint
- `npm run db:migrate` - create/apply a development migration
- `npm run db:seed` - seed the initial administrator
