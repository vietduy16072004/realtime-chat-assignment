using System.Security.Cryptography;
using RealtimeChat.Application.Abstractions.Media;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Domain.Media;
using SkiaSharp;

namespace RealtimeChat.Infrastructure.Media;

public sealed class SkiaImageProcessor : IImageProcessor
{
    public const long MaxUploadBytes = 10 * 1024 * 1024;
    public const int MaxDimension = 8192;

    public async Task<ProcessedImage> ProcessAsync(
        ImageProcessingRequest request, CancellationToken cancellationToken)
    {
        if (request.Length <= 0) throw new ValidationException("An image file is required.");
        if (request.Length > MaxUploadBytes) throw new ValidationException("Image exceeds the 10 MiB upload limit.");

        var source = new byte[(int)request.Length];
        if (await request.Content.ReadAtLeastAsync(source, source.Length, false, cancellationToken) != source.Length)
            throw InvalidImage();

        using var data = SKData.CreateCopy(source);
        using var codec = SKCodec.Create(data) ?? throw InvalidImage();
        var format = codec.EncodedFormat;
        if (format is not (SKEncodedImageFormat.Jpeg or SKEncodedImageFormat.Png))
            throw new ValidationException("Only JPEG and PNG images are supported.");
        if (codec.Info.Width > MaxDimension || codec.Info.Height > MaxDimension)
            throw new ValidationException("Image dimensions exceed 8192 pixels.");
        if (codec.FrameCount > 1 || (format == SKEncodedImageFormat.Png && IsAnimatedPng(source)))
            throw new ValidationException("Animated images are not supported.");

        cancellationToken.ThrowIfCancellationRequested();
        var jpeg = format == SKEncodedImageFormat.Jpeg;
        // Decode pixels into a new bitmap so no source metadata is carried across.
        using var bitmap = new SKBitmap(codec.Info.Width, codec.Info.Height, SKColorType.Rgba8888,
            jpeg ? SKAlphaType.Opaque : SKAlphaType.Unpremul);
        if (codec.GetPixels(bitmap.Info, bitmap.GetPixels()) != SKCodecResult.Success)
            throw InvalidImage();

        using var oriented = Orient(bitmap, codec.EncodedOrigin);
        var image = oriented ?? bitmap;
        cancellationToken.ThrowIfCancellationRequested();
        using var encoded = image.Encode(format, 90) ?? throw InvalidImage();
        if (encoded.Size > MaxUploadBytes)
            throw new ValidationException("Normalized image exceeds the 10 MiB upload limit.");

        var bytes = encoded.ToArray();
        var hash = Convert.ToHexString(SHA256.HashData(bytes)).ToLowerInvariant();
        return new ProcessedImage(
            new MemoryStream(bytes, writable: false),
            MediaAsset.SanitizeFileName(request.OriginalFileName),
            jpeg ? "image/jpeg" : "image/png", jpeg ? "jpg" : "png",
            bytes.Length, image.Width, image.Height, hash);
    }

    private static ValidationException InvalidImage() => new("Image content is invalid or unsupported.");

    // Some PNG decoders expose only the first frame of an APNG.
    private static bool IsAnimatedPng(ReadOnlySpan<byte> png)
    {
        var chunks = png[8..];
        while (chunks.Length >= 12)
        {
            var length = System.Buffers.Binary.BinaryPrimitives.ReadUInt32BigEndian(chunks);
            if (length > chunks.Length - 12) throw InvalidImage();
            var type = chunks.Slice(4, 4);
            if (type.SequenceEqual("acTL"u8)) return true;
            if (type.SequenceEqual("IDAT"u8)) return false;
            chunks = chunks[((int)length + 12)..];
        }
        throw InvalidImage();
    }

    private static SKBitmap? Orient(SKBitmap source, SKEncodedOrigin origin)
    {
        if (origin == SKEncodedOrigin.TopLeft) return null;
        var swap = origin is SKEncodedOrigin.LeftTop or SKEncodedOrigin.RightTop
            or SKEncodedOrigin.RightBottom or SKEncodedOrigin.LeftBottom;
        var width = swap ? source.Height : source.Width;
        var height = swap ? source.Width : source.Height;
        var result = new SKBitmap(width, height, source.ColorType, source.AlphaType);
        var input = System.Runtime.InteropServices.MemoryMarshal.Cast<byte, uint>(source.GetPixelSpan());
        var output = System.Runtime.InteropServices.MemoryMarshal.Cast<byte, uint>(result.GetPixelSpan());
        var flipX = origin is SKEncodedOrigin.TopRight or SKEncodedOrigin.BottomRight
            or SKEncodedOrigin.RightTop or SKEncodedOrigin.RightBottom;
        var flipY = origin is SKEncodedOrigin.BottomLeft or SKEncodedOrigin.BottomRight
            or SKEncodedOrigin.LeftBottom or SKEncodedOrigin.RightBottom;
        for (var y = 0; y < source.Height; y++)
        for (var x = 0; x < source.Width; x++)
        {
            var dx = swap ? y : x;
            var dy = swap ? x : y;
            if (flipX) dx = width - 1 - dx;
            if (flipY) dy = height - 1 - dy;
            output[dy * width + dx] = input[y * source.Width + x];
        }
        return result;
    }
}
