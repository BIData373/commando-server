import { config } from "dotenv";
import path from "node:path";

export const env = process.env.ENV ?? ''
export const envFilePath = [
  path.join(process.cwd(), 'config/common.env'),
  path.join(process.cwd(), `config`, env, '.env')
]

config({ path: envFilePath });

export const isDev = process.env.ENVIRONMENT === 'development'

export const serverPrefix = process.env.SERVER_PREFIX ?? ''
export const port = process.env.PORT;
export const corsAllowedOrigins = process.env.CORS_ALLOWED_ORIGINS?.split(',').map((origin) => origin.trim()).filter(Boolean) ?? []

export const swaggerEnabled = process.env.SWAGGER_ENABLED === 'true'

// Set to '1' automatically by Vercel at build and runtime
export const isVercel = process.env.VERCEL === '1'

export const ssoEnabled = process.env.VITE_USE_SSO === 'true'
export const ssoClientSecret = process.env.SSO_CLIENT_SECRET
export const ssoCodeIssuer = process.env.SSO_CODE_ISSUER
export const ssoClientId = process.env.SSO_CLIENT_ID
export const ssoRedirectUri = process.env.SSO_REDIRECT_URI
export const ssoSite = process.env.SSO_SITE

export const staticToken = process.env.STATIC_TOKEN

export const useSSL = process.env.DB_USE_SSL === 'true'
export const databaseUrl = process.env.DATABASE_URL!
export const postgresPrismaUrl = process.env.POSTGRES_PRISMA_URL
export const postgresHost = process.env.POSTGRES_HOST
export const postgresPort = Number(process.env.PG_PORT)
export const postgresUser = process.env.PGUSER
export const postgresPassword = process.env.POSTGRES_PASSWORD
export const postgresDatabase = process.env.POSTGRES_DATABASE

export const fileStorageUrl = process.env.FILE_STORAGE_URL
export const fileStorageApiKey = process.env.FILE_STORAGE_API_KEY
export const fileStorageAppName = process.env.FILE_STORAGE_APP_NAME
export const fileStorageFolder = process.env.FILE_STORAGE_FOLDER
export const fileStorageDriver = process.env.FILE_STORAGE_DRIVER === 's3' ? 's3' : 'api'
export const fileUploadLimitBytes = (Number(process.env.VITE_FILE_UPLOAD_LIMIT_MB) || 30) * 1024 * 1024

export const s3Region = process.env.S3_REGION
export const s3AccessKeyId = process.env.S3_ACCESS_KEY_ID
export const s3SecretAccessKey = process.env.S3_SECRET_ACCESS_KEY
export const s3Bucket = process.env.S3_BUCKET_NAME
export const s3EndpointUrl = process.env.S3_ENDPOINT_URL
export const s3RejectUnauthorized = process.env.S3_REJECT_UNAUTHORIZED !== 'false'

export const sendForbiddenMessages = process.env.SEND_FORBIDDEN_MESSAGES === 'true'
export const notificationsEnabled = process.env.VITE_NOTIFICATIONS_ENABLED === 'true'

export const useRedis = JSON.parse(process.env.USE_REDIS ?? 'false')
export const redisHost = process.env.REDIS_HOST
export const redisPort = Number(process.env.REDIS_PORT ?? 6379)
export const redisUsername = process.env.REDIS_USERNAME
export const redisPassword = process.env.REDIS_PASSWORD
export const redisSocketPrefix = process.env.REDIS_SOCKET_PREFIX

export const taskRunnerEnabled = process.env.TASK_RUNNER_ENABLED === 'true'
// Dev only, for when the task runner is off: answers the AI extraction itself. 'random' mixes tasks, empty and errors; 'tasks', 'empty' or 'error' force one
export const aiExtractionMock = process.env.AI_EXTRACTION_MOCK
export const rabbitmqUseSsl = process.env.RABBITMQ_USE_SSL === 'true'
export const rabbitmqHost = process.env.RABBITMQ_HOST
export const rabbitmqPort = Number(process.env.RABBITMQ_PORT)
export const rabbitmqVhost = process.env.RABBITMQ_VHOST ?? '/'
export const rabbitmqQueue = process.env.RABBITMQ_QUEUE

export const mockSsoPort = process.env.MOCK_SSO_PORT
export const mockUserId = process.env.MOCK_USER_ID
export const mockUpn = process.env.MOCK_UPN
export const mockName = process.env.MOCK_NAME
export const mockDisplayName = process.env.MOCK_DISPLAY_NAME
export const mockIsBI = process.env.MOCK_IS_BI

export const mockFileStoragePort = process.env.MOCK_FILE_STORAGE_PORT
export const mockFileStorageDir = process.env.MOCK_FILE_STORAGE_DIR

export const dbSSLCertName = process.env.DB_SSLCERT_NAME
export const dbSSLKeyName = process.env.DB_SSLKEY_NAME
export const dbSSLCertData = process.env.DB_SSLCERT_DATA
export const dbSSLKeyData = process.env.DB_SSLKEY_DATA
export const dbUseSSL = process.env.DB_USE_SSL

export const messageRelayUrl = process.env.MESSAGE_RELAY_URL
export const messageRelayToken = process.env.MESSAGE_RELAY_TOKEN
export const biChatChannelName = process.env.BI_CHAT_CHANNEL_NAME

export const notificationTemplate = process.env.NOTIFICATION_TEMPLATE
export const discussionNotificationTemplate = process.env.DISCUSSION_NOTIFICATION_TEMPLATE
export const vectorUrl = process.env.VECTOR_URL
export const chatUrl = process.env.VITE_CHAT_URL
export const messageRelayUsername = process.env.MESSAGE_RELAY_USERNAME

export const mirageEnabled = process.env.MIRAGE_ENABLED === 'true'
export const mirageUrl = process.env.MIRAGE_URL
export const mirageKey = process.env.MIRAGE_KEY
export const mirageVersion = process.env.MIRAGE_VERSION

export const redPhone = process.env.BI_RED_PHONE
export const chatChannel = process.env.VITE_CHAT_CHANNEL
export const chatChannelUrl = chatUrl && chatChannel
  ? new URL(`/channel/${chatChannel}`, chatUrl).href
  : undefined

export const invalidationDays = Number(process.env.TASK_INVALIDATION_DAYS) || 30