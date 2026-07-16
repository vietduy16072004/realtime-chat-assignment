using RealtimeChat.Api.Realtime;

namespace RealtimeChat.IntegrationTests.Realtime;

public sealed class RealtimeConnectionTrackerTests
{
    [Fact]
    public void MultipleConnectionsTransitionOnlyAtFirstAddAndFinalRemove()
    {
        var tracker = new RealtimeConnectionTracker();
        var userId = Guid.NewGuid();

        Assert.True(tracker.Add(userId, "one").TransitionedOnline);
        Assert.False(tracker.Add(userId, "two").TransitionedOnline);
        Assert.False(tracker.Remove("one").TransitionedOffline);
        Assert.Single(tracker.GetConnections(userId));
        Assert.True(tracker.Remove("two").TransitionedOffline);
        Assert.Empty(tracker.GetConnections(userId));
    }

    [Fact]
    public void UnknownRemovalIsSafeAndUsersDoNotShareConnections()
    {
        var tracker = new RealtimeConnectionTracker();
        var first = Guid.NewGuid();
        var second = Guid.NewGuid();
        tracker.Add(first, "first");
        tracker.Add(second, "second");

        Assert.False(tracker.Remove("unknown").TransitionedOffline);
        Assert.Equal(["first"], tracker.GetConnections(first));
        Assert.Equal(["second"], tracker.GetConnections(second));
    }

    [Fact]
    public async Task ConcurrentAddsAndRemovesDoNotThrowOrLeakConnections()
    {
        var tracker = new RealtimeConnectionTracker();
        var userId = Guid.NewGuid();
        var ids = Enumerable.Range(0, 100).Select(x => $"connection-{x}").ToArray();

        await Task.WhenAll(ids.Select(id => Task.Run(() => tracker.Add(userId, id))));
        Assert.Equal(ids.Length, tracker.GetConnections(userId).Count);
        await Task.WhenAll(ids.Select(id => Task.Run(() => tracker.Remove(id))));
        Assert.Empty(tracker.GetConnections(userId));
    }
}
