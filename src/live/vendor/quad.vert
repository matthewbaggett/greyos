#version 300 es
// Generated from win-tc d5df6fa325 (wallpaper/clouds/shaders/quad.vert) by scripts/sync-win-tc.mjs. Do not edit by hand.
in vec2 a;
out vec2 vUv;
void main() { vUv = a * 0.5 + 0.5; gl_Position = vec4(a, 0.0, 1.0); }
