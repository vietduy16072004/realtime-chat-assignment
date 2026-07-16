using Microsoft.Extensions.Configuration;

namespace RealtimeChat.Infrastructure.Media;

public sealed record MediaStorageOptions(
    string Endpoint,
    string AccessKey,
    string SecretKey,
    string BucketName,
    bool UseSsl)
{
    public static MediaStorageOptions FromConfiguration(IConfiguration configuration)
    {
        var options = TryFromConfiguration(configuration);
        if (options is null)
            throw new InvalidOperationException(
                "MediaStorage configuration is required. Configure it with User Secrets or environment variables.");
        return options;
    }

    public static MediaStorageOptions? TryFromConfiguration(IConfiguration configuration)
    {
        var section = configuration.GetSection("MediaStorage");
        var options = new MediaStorageOptions(
            section["Endpoint"]?.Trim() ?? string.Empty,
            section["AccessKey"] ?? string.Empty,
            section["SecretKey"] ?? string.Empty,
            section["BucketName"]?.Trim() ?? string.Empty,
            section.GetValue<bool>("UseSsl"));
        if (string.IsNullOrWhiteSpace(options.Endpoint)
            || string.IsNullOrWhiteSpace(options.AccessKey)
            || string.IsNullOrWhiteSpace(options.SecretKey)
            || string.IsNullOrWhiteSpace(options.BucketName))
            return null;
        return options;
    }
}
