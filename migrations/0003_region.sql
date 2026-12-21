-- Coarse session location from Cloudflare's request.cf: ISO country code and region name.
-- Never stores IP, city, postal code, coordinates, ASN or user agent.
-- Apply: wrangler d1 execute mi-telemetry --remote --file migrations/0003_region.sql
ALTER TABLE sessions ADD COLUMN country TEXT;
ALTER TABLE sessions ADD COLUMN region TEXT;
