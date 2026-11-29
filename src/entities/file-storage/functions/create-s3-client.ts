import { S3Client } from '@aws-sdk/client-s3';
import { NodeHttpHandler } from '@smithy/node-http-handler';
import * as https from 'node:https';
import {
  s3AccessKeyId,
  s3Bucket,
  s3EndpointUrl,
  s3Region,
  s3RejectUnauthorized,
  s3SecretAccessKey
} from '../../../common/consts/env';

export const S3_REQUIRED_ENV = {
  S3_REGION: s3Region,
  S3_ACCESS_KEY_ID: s3AccessKeyId,
  S3_SECRET_ACCESS_KEY: s3SecretAccessKey,
  S3_BUCKET_NAME: s3Bucket,
  S3_ENDPOINT_URL: s3EndpointUrl
};

export function createS3Client(requestTimeout: number) {
  return new S3Client({
    region: s3Region!,
    endpoint: s3EndpointUrl,
    forcePathStyle: true,
    credentials: {
      accessKeyId: s3AccessKeyId!,
      secretAccessKey: s3SecretAccessKey!
    },
    requestHandler: new NodeHttpHandler({
      requestTimeout,
      httpsAgent: new https.Agent({ rejectUnauthorized: s3RejectUnauthorized })
    })
  });
}
