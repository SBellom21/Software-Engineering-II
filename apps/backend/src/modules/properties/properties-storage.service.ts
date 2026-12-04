import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { HttpStatus, Injectable } from '@nestjs/common';
import { DomainErrorCode } from '@arriendos/api-types';
import { randomUUID } from 'crypto';
import { z } from 'zod';
import { DomainException } from '../../common/Exceptions/domain.exception';

export const UploadUrlsRequestSchema = z.object({
  files: z
    .array(
      z.object({
        contentType: z.enum(['image/webp', 'image/jpeg', 'image/png']),
        fileName: z.string().min(1).max(120).optional(),
      }),
    )
    .min(1)
    .max(10),
});

export type UploadUrlsRequestDto = z.infer<typeof UploadUrlsRequestSchema>;

const EXT_BY_MIME: Record<'image/webp' | 'image/jpeg' | 'image/png', string> = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/png': 'png',
};

@Injectable()
export class PropertiesStorageService {
  private readonly bucket = process.env.S3_BUCKET_PHOTOS ?? 'arriendos-photos-cdn';
  private readonly publicBaseUrl =
    process.env.S3_PHOTOS_PUBLIC_URL ?? 'http://localhost:9000/arriendos-photos-cdn';

  private createClient(): S3Client {
    const endpoint = process.env.S3_ENDPOINT ?? 'http://localhost:9000';
    const accessKeyId = process.env.S3_ACCESS_KEY_ID ?? 'minioadmin';
    const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY ?? 'minioadmin123';
    const region = process.env.S3_REGION ?? 'auto';

    return new S3Client({
      region,
      endpoint,
      forcePathStyle: true,
      credentials: { accessKeyId, secretAccessKey },
    });
  }

  async createPresignedUploadUrls(landlordId: bigint, dto: UploadUrlsRequestDto) {
    if (!dto.files.length) {
      throw new DomainException(
        DomainErrorCode.VALIDATION_ERROR,
        'Debes solicitar al menos una URL de carga.',
        HttpStatus.BAD_REQUEST,
        'Solicitud inválida',
      );
    }

    const client = this.createClient();
    const uploads = await Promise.all(
      dto.files.map(async (file) => {
        const ext = EXT_BY_MIME[file.contentType];
        const storageRef = `properties/${landlordId.toString()}/${randomUUID()}.${ext}`;
        const command = new PutObjectCommand({
          Bucket: this.bucket,
          Key: storageRef,
          ContentType: file.contentType,
        });
        const uploadUrl = await getSignedUrl(client, command, { expiresIn: 300 });
        return {
          storageRef,
          uploadUrl,
          publicUrl: `${this.publicBaseUrl.replace(/\/$/, '')}/${storageRef}`,
          expiresInSeconds: 300,
        };
      }),
    );

    return { uploads };
  }
}
