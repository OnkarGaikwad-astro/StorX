import 'dart:convert';
import 'dart:typed_data';
import 'package:http/http.dart' as http;

import 'client.dart';
import 'types.dart';

class StorXStorageClient {
  final StorXClient _client;

  StorXStorageClient(this._client);

  StorXStorageBucketClient from(String bucket) =>
      StorXStorageBucketClient(_client, bucket);

  Future<StorXResponse<List<StorageBucket>>> listBuckets() {
    return _client.requestJson<List<StorageBucket>>(
      '/api/v1/sdk/storage/buckets',
      decode: (json) => (json as List<dynamic>)
          .map((e) => StorageBucket.fromJson(e as Map<String, dynamic>))
          .toList(),
    );
  }

  Future<StorXResponse<StorageBucket>> createBucket(
    String name, {
    bool isPublic = false,
  }) {
    return _client.requestJson<StorageBucket>(
      '/api/v1/sdk/storage/buckets',
      method: 'POST',
      body: {'name': name, 'public': isPublic},
      decode: (json) => StorageBucket.fromJson(json as Map<String, dynamic>),
    );
  }
}

class StorXStorageBucketClient {
  final StorXClient _client;
  final String bucket;

  StorXStorageBucketClient(this._client, this.bucket);

  Future<StorXResponse<StorageFileEntry>> uploadBytes(
    String filePath,
    Uint8List bytes, {
    String contentType = 'application/octet-stream',
  }) async {
    final cleanPath = filePath.replaceAll(RegExp(r'^/+'), '');
    final encodedBucket = Uri.encodeComponent(bucket);
    final uri = _client.buildUri('/api/v1/sdk/storage/buckets/$encodedBucket/upload');

    try {
      final request = http.MultipartRequest('POST', uri);
      request.files.add(
        http.MultipartFile.fromBytes(
          'file',
          bytes,
          filename: cleanPath,
        ),
      );
      final streamed = await _client.sendMultipart(request);
      final response = await http.Response.fromStream(streamed);
      final decoded = response.body.isNotEmpty
          ? jsonDecode(response.body) as Map<String, dynamic>
          : <String, dynamic>{};

      if (response.statusCode < 200 || response.statusCode >= 300) {
        final errMap = decoded['error'] as Map<String, dynamic>?;
        return StorXResponse<StorageFileEntry>(
          error: errMap != null
              ? StorXError.fromJson(errMap, response.statusCode)
              : StorXError(
                  message: 'Upload failed (${response.statusCode})',
                  code: 'UPLOAD_FAILED',
                  status: response.statusCode,
                ),
        );
      }

      return StorXResponse<StorageFileEntry>(
        data: StorageFileEntry.fromJson(
          decoded['data'] as Map<String, dynamic>,
        ),
      );
    } catch (err) {
      return StorXResponse<StorageFileEntry>(
        error: StorXError(
          message: err.toString(),
          code: 'NETWORK_ERROR',
          status: 0,
        ),
      );
    }
  }

  Future<StorXResponse<List<int>>> download(String fileId) {
    final encodedBucket = Uri.encodeComponent(bucket);
    final encodedId = Uri.encodeComponent(fileId);
    return _client.requestBytes(
      '/api/v1/sdk/storage/buckets/$encodedBucket/files/$encodedId/download',
    );
  }

  Future<StorXResponse<List<StorageFileEntry>>> list() {
    final encodedBucket = Uri.encodeComponent(bucket);
    return _client.requestJson<List<StorageFileEntry>>(
      '/api/v1/sdk/storage/buckets/$encodedBucket/files',
      decode: (json) => (json as List<dynamic>)
          .map((e) => StorageFileEntry.fromJson(e as Map<String, dynamic>))
          .toList(),
    );
  }

  Future<StorXResponse<StorageFileEntry>> getMetadata(String fileId) {
    final encodedBucket = Uri.encodeComponent(bucket);
    final encodedId = Uri.encodeComponent(fileId);
    return _client.requestJson<StorageFileEntry>(
      '/api/v1/sdk/storage/buckets/$encodedBucket/files/$encodedId',
      decode: (json) =>
          StorageFileEntry.fromJson(json as Map<String, dynamic>),
    );
  }

  Future<StorXResponse<bool>> remove(String fileId) {
    final encodedBucket = Uri.encodeComponent(bucket);
    final encodedId = Uri.encodeComponent(fileId);
    return _client.requestJson<bool>(
      '/api/v1/sdk/storage/buckets/$encodedBucket/files/$encodedId',
      method: 'DELETE',
      decode: (json) => ((json as Map<String, dynamic>)['deleted'] as bool?) ?? true,
    );
  }

  String getPublicUrl(String fileId, {String? projectId}) {
    final pid = projectId ?? _client.projectId;
    if (pid == null || pid.isEmpty) {
      throw ArgumentError(
        'projectId is required to construct a public URL.',
      );
    }
    return _client
        .buildUri(
          '/api/v1/storage/public/${Uri.encodeComponent(pid)}/${Uri.encodeComponent(bucket)}/${Uri.encodeComponent(fileId)}',
        )
        .toString();
  }

  Future<StorXResponse<SignedUrlResult>> createSignedUrl(
    String fileId, {
    int expiresInSeconds = 3600,
  }) {
    final encodedBucket = Uri.encodeComponent(bucket);
    final encodedId = Uri.encodeComponent(fileId);
    return _client.requestJson<SignedUrlResult>(
      '/api/v1/sdk/storage/buckets/$encodedBucket/files/$encodedId/sign',
      method: 'POST',
      body: {'expiresInSeconds': expiresInSeconds},
      decode: (json) =>
          SignedUrlResult.fromJson(json as Map<String, dynamic>),
    );
  }
}
