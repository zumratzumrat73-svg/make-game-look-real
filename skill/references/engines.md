# Where each layer lives in other engines

Menu names move between versions. If one isn't there, search the engine's own documentation for the setting's name.

## Unity (URP, good for phones)
| Layer | Where |
|---|---|
| Colour | Project Settings, Player: colour space Linear. A Global Volume with Tonemapping (ACES) and Color Adjustments |
| Light | One Directional Light, warm. Lighting window: Environment Lighting from the skybox, kept low |
| Materials | Shader "Universal Render Pipeline/Lit" (Smoothness is 1 minus roughness). "Complex Lit" adds Clear Coat |
| Reflections | A Reflection Probe near the player, or the skybox as reflection source. Bake it |
| Textures | Normal maps imported as type "Normal map". Aniso Level 4 to 8 on the ground |
| Shadows | URP Asset: Max Distance 50 to 80, soft shadows on, 2 cascades on phones |
| Haze | Lighting window: Fog, Exponential Squared, in the horizon's colour |
| Camera | Volume: Bloom with threshold 1 or higher, Motion Blur low, Vignette 0.2. Contact shade: the Screen Space Ambient Occlusion renderer feature |

Tick "Post Processing" on the camera, and HDR in the URP Asset. Without them the Volume shows nothing or the glow is wrong.

## Unreal
| Layer | Where |
|---|---|
| Colour | Filmic tone mapping is already on. Lock Auto Exposure (same minimum and maximum) so pictures can be compared |
| Light | Directional Light, Sky Light, Sky Atmosphere |
| Materials | Base Color, Roughness, Metallic, Normal. Shading model "Clear Coat" for car paint |
| Shadows | Virtual Shadow Maps on computers, cascades of 50 to 80 m on phones |
| Haze | Exponential Height Fog |
| Camera | Post Process Volume: Bloom, Motion Blur, Ambient Occlusion, Vignette. Unreal's defaults are strong, so turn them down |

## Godot 4
| Layer | Where |
|---|---|
| Colour | WorldEnvironment: Tonemap ACES or AgX |
| Light | DirectionalLight3D, with ambient light from the sky, kept low |
| Materials | StandardMaterial3D: Metallic, Roughness, Clearcoat, Normal Map |
| Reflections | The sky, plus a ReflectionProbe near the player |
| Shadows | DirectionalLight3D: Max Distance 50 to 80, blur 1 to 1.5 |
| Haze | WorldEnvironment: Fog, in the horizon's colour |
| Camera | WorldEnvironment: Glow with HDR threshold 1, SSAO, Adjustments |

SSAO needs the Forward+ renderer. On the Mobile renderer, use dark blob pictures under objects.
