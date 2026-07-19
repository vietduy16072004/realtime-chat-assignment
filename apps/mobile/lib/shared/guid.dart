final _guidPattern = RegExp(
  r'^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$',
  caseSensitive: false,
);

String? normalizeGuid(String? value) {
  final normalized = value?.trim().toLowerCase();
  return normalized != null && _guidPattern.hasMatch(normalized)
      ? normalized
      : null;
}
