using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using RealtimeChat.Application.Features.Authentication.GetCurrentUser;
using RealtimeChat.Application.Features.Authentication.Login;
using RealtimeChat.Application.Features.Authentication.Logout;
using RealtimeChat.Application.Features.Authentication.Refresh;
using RealtimeChat.Application.Features.Authentication.Register;
using RealtimeChat.Contracts.Authentication;

namespace RealtimeChat.Api.Controllers;

[ApiController]
[Route("api/auth")]
public sealed class AuthController(
    RegisterHandler registerHandler,
    LoginHandler loginHandler,
    RefreshHandler refreshHandler,
    LogoutHandler logoutHandler,
    GetCurrentUserHandler getCurrentUserHandler) : ControllerBase
{
    [AllowAnonymous]
    [HttpPost("register")]
    public async Task<ActionResult<AuthTokenResponse>> Register(
        RegisterRequest request,
        CancellationToken cancellationToken) =>
        Ok(await registerHandler.HandleAsync(
            new RegisterCommand(request.Email, request.Username, request.Password), cancellationToken));

    [AllowAnonymous]
    [HttpPost("login")]
    public async Task<ActionResult<AuthTokenResponse>> Login(
        LoginRequest request,
        CancellationToken cancellationToken) =>
        Ok(await loginHandler.HandleAsync(
            new LoginCommand(request.Login, request.Password), cancellationToken));

    [AllowAnonymous]
    [HttpPost("refresh")]
    public async Task<ActionResult<AuthTokenResponse>> Refresh(
        RefreshTokenRequest request,
        CancellationToken cancellationToken) =>
        Ok(await refreshHandler.HandleAsync(
            new RefreshCommand(request.RefreshToken), cancellationToken));

    [AllowAnonymous]
    [HttpPost("logout")]
    public async Task<IActionResult> Logout(
        LogoutRequest request,
        CancellationToken cancellationToken)
    {
        await logoutHandler.HandleAsync(new LogoutCommand(request.RefreshToken), cancellationToken);
        return NoContent();
    }

    [Authorize]
    [HttpGet("me")]
    public async Task<ActionResult<UserResponse>> Me(CancellationToken cancellationToken) =>
        Ok(await getCurrentUserHandler.HandleAsync(cancellationToken));
}
