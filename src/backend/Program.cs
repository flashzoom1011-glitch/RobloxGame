var builder = WebApplication.CreateBuilder(args);

builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

builder.Services.AddCors(options =>
{
    options.AddPolicy("Frontend", policy =>
    {
        policy.WithOrigins("http://localhost:5173")
            .AllowAnyHeader()
            .AllowAnyMethod();
    });
});

var app = builder.Build();

app.UseSwagger();
app.UseSwaggerUI();

app.UseCors("Frontend");

app.MapGet("/", () => Results.Ok(new
{
    message = "Paradox backend is running",
    swagger = "/swagger",
    health = "/api/health",
    menu = "/api/menu"
}));

app.MapGet("/api/health", () => Results.Ok(new { status = "ok" }));

app.MapGet("/api/menu", () =>
{
    var menu = new
    {
        title = "Paradox: Echoes",
        subtitle = "A lightweight anime-inspired action RPG prototype",
        version = "0.1.0-alpha",
        cards = new[]
        {
            new
            {
                key = "play",
                title = "Enter World",
                description = "Jump into a starter district, complete quests, and test your first weapon skill.",
                cta = "Play"
            },
            new
            {
                key = "loadout",
                title = "Loadout",
                description = "Preview your faction, starter weapon, and movement style before deployment.",
                cta = "Customize"
            },
            new
            {
                key = "ranked",
                title = "Ranked Preview",
                description = "Check season rewards and ranked requirements for future builds.",
                cta = "View"
            }
        }
    };

    return Results.Ok(menu);
});

app.Run();
