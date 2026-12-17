import 'dart:convert';
import 'dart:typed_data';
import 'package:storx_flutter/storx_flutter.dart';

Future<void> main() async {
  final storx = StorXClient(
    url: 'https://storx-api.vercel.app',
    key: 'pk_live_your_public_key',
    projectId: 'your-project-id',
  );

  // Select with filter, sorting, and pagination
  final res = await storx
      .from('users')
      .select()
      .eq('age', 20)
      .order('created_at', ascending: false)
      .limit(10)
      .execute();

  if (res.hasError) {
    print('Query failed: ${res.error}');
  } else {
    print('Users: ${res.data}');
  }

  // Upload bytes to Storage
  final uploadRes = await storx.storage.from('avatars').uploadBytes(
        'hello.txt',
        Uint8List.fromList(utf8.encode('Hello from Flutter!')),
        contentType: 'text/plain',
      );

  if (uploadRes.isOk) {
    print('Uploaded file ID: ${uploadRes.data!.id}');
  }

  storx.close();
}
