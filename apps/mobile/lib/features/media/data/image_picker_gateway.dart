import 'package:image_picker/image_picker.dart';
import 'package:realtime_chat_mobile/features/conversations/domain/chat_models.dart';
import 'package:realtime_chat_mobile/features/conversations/domain/chat_repository.dart';

final class ImagePickerGateway implements GalleryImagePicker {
  ImagePickerGateway(this._picker);
  final ImagePicker _picker;

  @override
  Future<SelectedImage?> pickImage() async {
    final file = await _picker.pickImage(source: ImageSource.gallery);
    if (file == null) return null;
    final bytes = await file.readAsBytes();
    final lowerName = file.name.toLowerCase();
    final contentType =
        file.mimeType ??
        (lowerName.endsWith('.png') ? 'image/png' : 'image/jpeg');
    return SelectedImage(
      name: file.name,
      contentType: contentType,
      bytes: bytes,
    );
  }
}
