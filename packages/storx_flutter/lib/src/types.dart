class StorXError {
  final String message;
  final String code;
  final int status;
  final dynamic details;

  const StorXError({
    required this.message,
    required this.code,
    required this.status,
    this.details,
  });

  factory StorXError.fromJson(Map<String, dynamic> json, int status) {
    return StorXError(
      message: (json['message'] as String?) ?? 'Request failed',
      code: (json['code'] as String?) ?? 'INTERNAL_ERROR',
      status: status,
      details: json['details'],
    );
  }

  @override
  String toString() => 'StorXError($status $code): $message';
}

class StorXResponse<T> {
  final T? data;
  final StorXError? error;
  final int? count;

  const StorXResponse({this.data, this.error, this.count});

  bool get hasError => error != null;
  bool get isOk => error == null;
}

class StorageBucket {
  final String name;
  final bool isPublic;
  final String? driveFolderId;
  final String? createdAt;

  const StorageBucket({
    required this.name,
    required this.isPublic,
    this.driveFolderId,
    this.createdAt,
  });

  factory StorageBucket.fromJson(Map<String, dynamic> json) {
    return StorageBucket(
      name: json['name'] as String,
      isPublic: (json['public'] as bool?) ?? false,
      driveFolderId: json['driveFolderId'] as String?,
      createdAt: json['createdAt'] as String?,
    );
  }
}

class StorageFileEntry {
  final String id;
  final String name;
  final String path;
  final String bucket;
  final int size;
  final String mimeType;
  final String driveFileId;
  final String createdAt;

  const StorageFileEntry({
    required this.id,
    required this.name,
    required this.path,
    required this.bucket,
    required this.size,
    required this.mimeType,
    required this.driveFileId,
    required this.createdAt,
  });

  factory StorageFileEntry.fromJson(Map<String, dynamic> json) {
    return StorageFileEntry(
      id: json['id'] as String,
      name: json['name'] as String,
      path: json['path'] as String,
      bucket: json['bucket'] as String,
      size: (json['size'] as num).toInt(),
      mimeType: json['mimeType'] as String,
      driveFileId: json['driveFileId'] as String,
      createdAt: json['createdAt'] as String,
    );
  }
}

class SignedUrlResult {
  final String signedUrl;
  final String expiresAt;

  const SignedUrlResult({
    required this.signedUrl,
    required this.expiresAt,
  });

  factory SignedUrlResult.fromJson(Map<String, dynamic> json) {
    return SignedUrlResult(
      signedUrl: json['signedUrl'] as String,
      expiresAt: json['expiresAt'] as String,
    );
  }
}
