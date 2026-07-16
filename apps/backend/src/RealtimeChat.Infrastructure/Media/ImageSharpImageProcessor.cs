using System.Security.Cryptography;
using RealtimeChat.Application.Abstractions.Media;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Domain.Media;
using SixLabors.ImageSharp;
using SixLabors.ImageSharp.Formats.Jpeg;
using SixLabors.ImageSharp.Formats.Png;
using SixLabors.ImageSharp.Processing;

namespace RealtimeChat.Infrastructure.Media;

public sealed class ImageSharpImageProcessor : IImageProcessor
{
    public const long MaxUploadBytes = 10 * 1024 * 1024;
    public const int MaxDimension = 8192;

    public async Task<ProcessedImage> ProcessAsync(
        ImageProcessingRequest request, CancellationToken cancellationToken)
    {
        if (request.Length <= 0) throw new ValidationException("An image file is required.");
        if (request.Length > MaxUploadBytes) throw new ValidationException("Image exceeds the 10 MiB upload limit.");

        try
        {
            using var image = await Image.LoadAsync(request.Content, cancellationToken);
            var format = image.Metadata.DecodedImageFormat;
            var isJpeg = format?.Name.Equals("JPEG", StringComparison.OrdinalIgnoreCase) == true;
            var isPng = format?.Name.Equals("PNG", StringComparison.OrdinalIgnoreCase) == true;
            if (!isJpeg && !isPng) throw new ValidationException("Only JPEG and PNG images are supported.");
            if (image.Frames.Count != 1) throw new ValidationException("Animated images are not supported.");
            if (image.Width > MaxDimension || image.Height > MaxDimension)
                throw new ValidationException("Image dimensions exceed 8192 pixels.");

            image.Mutate(x => x.AutoOrient());
            image.Metadata.ExifProfile = null;
            image.Metadata.XmpProfile = null;
            image.Metadata.IccProfile = null;
            image.Metadata.IptcProfile = null;

            var normalized = new MemoryStream();
            if (isJpeg)
                await image.SaveAsJpegAsync(normalized, new JpegEncoder { Quality = 90 }, cancellationToken);
            else
                await image.SaveAsPngAsync(normalized, new PngEncoder(), cancellationToken);
            if (normalized.Length > MaxUploadBytes)
            {
                await normalized.DisposeAsync();
                throw new ValidationException("Normalized image exceeds the 10 MiB upload limit.");
            }
            normalized.Position = 0;
            var hash = Convert.ToHexString(await SHA256.HashDataAsync(normalized, cancellationToken)).ToLowerInvariant();
            normalized.Position = 0;
            return new ProcessedImage(
                normalized,
                MediaAsset.SanitizeFileName(request.OriginalFileName),
                isJpeg ? "image/jpeg" : "image/png",
                isJpeg ? "jpg" : "png",
                normalized.Length,
                image.Width,
                image.Height,
                hash);
        }
        catch (UnknownImageFormatException)
        {
            throw new ValidationException("Image content is invalid or unsupported.");
        }
        catch (InvalidImageContentException)
        {
            throw new ValidationException("Image content is invalid or unsupported.");
        }
    }
}
