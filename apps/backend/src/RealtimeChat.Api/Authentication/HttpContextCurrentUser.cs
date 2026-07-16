using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using RealtimeChat.Application.Abstractions.Authentication;

namespace RealtimeChat.Api.Authentication;

public sealed class HttpContextCurrentUser(IHttpContextAccessor httpContextAccessor) : ICurrentUser
{
    public bool IsAuthenticated => UserId.HasValue;

    public Guid? UserId
    {
        get
        {
            var principal = httpContextAccessor.HttpContext?.User;
            if (principal?.Identity?.IsAuthenticated != true) return null;

            var value = principal.FindFirstValue(JwtRegisteredClaimNames.Sub) ??
                        principal.FindFirstValue(ClaimTypes.NameIdentifier);
            return Guid.TryParse(value, out var userId) ? userId : null;
        }
    }
}
