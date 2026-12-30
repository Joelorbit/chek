/// chek - a Dart client library for the chek receipt verification service.
///
/// chek is a free Ethiopian receipt verification service that allows you to
/// verify bank transfer receipts from Ethiopian banks via a simple REST API.
///
/// ## Quick start
///
/// ```dart
/// import 'package:chek/chek.dart';
///
/// void main() async {
///   final client = ChekClient();
///
///   final result = await client.verify(
///     bank: 'cbe',
///     reference: 'RT123456789',
///     accountNumber: '1000123456789',
///   );
///
///   print(result.verified); // true or false
///   print(result.senderName);
///   print(result.amount);
///
///   client.close();
/// }
/// ```
///
/// See [ChekClient] for the full API.
library;

export 'src/chek_client.dart';
export 'src/models.dart';
export 'src/verify_options.dart';
