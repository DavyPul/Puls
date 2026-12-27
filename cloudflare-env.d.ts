declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    PULS_OWNER?: string;
    PULS_SEAL?: string;
    BUCKET?: R2Bucket;
  }
}
