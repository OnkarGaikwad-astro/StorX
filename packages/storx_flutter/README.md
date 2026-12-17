# storx_flutter

Official Dart and Flutter SDK for **StorX** — the Google Drive-powered Backend-as-a-Service platform.

## Installation

Add `storx_flutter` to your `pubspec.yaml`:

```yaml
dependencies:
  storx_flutter: ^0.1.0
```

> **Note:** `storx_flutter` is prepared in this monorepo at `packages/storx_flutter` and has not yet been published to pub.dev. For local development, reference it by path:
> ```yaml
> dependencies:
>   storx_flutter:
>     path: ../packages/storx_flutter
> ```

## Usage

```dart
import 'package:storx_flutter/storx_flutter.dart';

final storx = StorXClient(
  url: 'https://storx-api.vercel.app',
  key: 'pk_live_your_public_key',
  projectId: 'your-project-id',
);

final result = await storx
    .from('users')
    .select()
    .eq('age', 20)
    .execute();
```
