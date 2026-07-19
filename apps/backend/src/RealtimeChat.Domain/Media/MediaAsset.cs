using RealtimeChat.Domain.Common;

namespace RealtimeChat.Domain.Media;

public sealed class MediaAsset
{
    public const int MaxFileNameLength = 255;
    public const int Sha256HexLength = 64;

    private MediaAsset() { }

    public MediaAsset(
        Guid id,
        Guid ownerUserId,
        string objectKey,
        string originalFileName,
        string contentType,
        long sizeBytes,
        int width,
        int height,
        string sha256,
        DateTimeOffset createdAt,
        MediaOrigin origin = MediaOrigin.UserUpload,
        string? provider = null,
        string? model = null)
    {
        if (id == Guid.Empty || ownerUserId == Guid.Empty)
            throw new DomainException("Media asset and owner ids are required.");
        if (string.IsNullOrWhiteSpace(objectKey)) throw new DomainException("Object key is required.");
        if (objectKey.Contains("..", StringComparison.Ordinal) || objectKey.StartsWith('/'))
            throw new DomainException("Object key is invalid.");

        var fileName = SanitizeFileName(originalFileName);
        if (contentType is not ("image/jpeg" or "image/png"))
            throw new DomainException("Only JPEG and PNG media are supported.");
        if (sizeBytes <= 0 || width <= 0 || height <= 0)
            throw new DomainException("Media size and dimensions must be positive.");
        var normalizedHash = sha256.Trim().ToLowerInvariant();
        if (normalizedHash.Length != Sha256HexLength || normalizedHash.Any(x => !Uri.IsHexDigit(x)))
            throw new DomainException("SHA-256 must be normalized hexadecimal.");
        if (!Enum.IsDefined(origin)) throw new DomainException("Media origin is invalid.");
        var normalizedProvider = NormalizeAuditValue(provider, "provider");
        var normalizedModel = NormalizeAuditValue(model, "model");
        if (origin == MediaOrigin.UserUpload && (normalizedProvider is not null || normalizedModel is not null))
            throw new DomainException("Uploaded media cannot contain AI provider metadata.");

        Id = id;
        OwnerUserId = ownerUserId;
        ObjectKey = objectKey.Trim();
        OriginalFileName = fileName;
        ContentType = contentType;
        SizeBytes = sizeBytes;
        Width = width;
        Height = height;
        Sha256 = normalizedHash;
        CreatedAt = createdAt.ToUniversalTime();
        Origin = origin;
        Provider = normalizedProvider;
        Model = normalizedModel;
    }

    public Guid Id { get; private set; }
    public Guid OwnerUserId { get; private set; }
    public string ObjectKey { get; private set; } = string.Empty;
    public string OriginalFileName { get; private set; } = string.Empty;
    public string ContentType { get; private set; } = string.Empty;
    public long SizeBytes { get; private set; }
    public int Width { get; private set; }
    public int Height { get; private set; }
    public string Sha256 { get; private set; } = string.Empty;
    public DateTimeOffset CreatedAt { get; private set; }
    public DateTimeOffset? AttachedAt { get; private set; }
    public DateTimeOffset? DeletedAt { get; private set; }
    public MediaOrigin Origin { get; private set; }
    public string? Provider { get; private set; }
    public string? Model { get; private set; }

    public void Attach(DateTimeOffset attachedAt)
    {
        if (DeletedAt.HasValue) throw new DomainException("A deleted media asset cannot be attached.");
        if (AttachedAt.HasValue) throw new DomainException("Media asset is already attached.");
        if (attachedAt < CreatedAt) throw new DomainException("Attach time cannot predate creation.");
        AttachedAt = attachedAt.ToUniversalTime();
    }

    public void SoftDelete(DateTimeOffset deletedAt)
    {
        if (DeletedAt.HasValue) return;
        if (deletedAt < CreatedAt) throw new DomainException("Deletion time cannot predate creation.");
        DeletedAt = deletedAt.ToUniversalTime();
    }

    public static string SanitizeFileName(string? value)
    {
        var name = Path.GetFileName(value ?? string.Empty).Trim();
        var sanitized = new string(name.Select(x => char.IsControl(x) || Path.GetInvalidFileNameChars().Contains(x) ? '_' : x).ToArray());
        if (string.IsNullOrWhiteSpace(sanitized)) sanitized = "image";
        return sanitized.Length <= MaxFileNameLength ? sanitized : sanitized[..MaxFileNameLength];
    }

    private static string? NormalizeAuditValue(string? value, string name)
    {
        var normalized = value?.Trim();
        if (string.IsNullOrEmpty(normalized)) return null;
        if (normalized.Length > 100) throw new DomainException($"AI {name} cannot exceed 100 characters.");
        return normalized;
    }
}
