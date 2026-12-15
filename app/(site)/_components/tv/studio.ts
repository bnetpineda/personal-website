import { materials as surface, powerX, presets } from "./geometry";

// The HTML sitting in the bezel uses this same projection, including the
// pivot inside the case. Overscan leaves room for the sides when turning.
export const camera = { width: 1120, height: 960, distance: 3200, pivot: 110 };

export const vertex = `#version 300 es
layout(location = 0) in vec3 position;
layout(location = 1) in vec3 normal;
layout(location = 2) in float material;

uniform vec2 angles;
uniform float press;
uniform vec4 travel;
out vec3 point;
out vec3 N;
out vec3 view;
flat out int finish;

void main() {
  vec2 c = cos(angles);
  vec2 s = sin(angles);
  mat3 yaw = mat3(c.x,0.,-s.x, 0.,1.,0., s.x,0.,c.x);
  mat3 pitch = mat3(1.,0.,0., 0.,c.y,s.y, 0.,-s.y,c.y);
  mat3 rotation = yaw * pitch;

  point = position;
  finish = int(material);
  if (finish == ${surface.key}) point.z -= press * 11.;
  if (finish >= ${surface.home}) {
    float t = travel[finish - ${surface.home}];
    point.z -= 14. * t;
    point.y += 4. * t - 3.;
  }
  vec3 pivot = vec3(0., 0., ${camera.pivot}.);
  vec3 p = rotation * (point - vec3(450.,385.,0.) + pivot) - pivot;
  N = rotation * normal;
  view = vec3(0., 0., ${camera.distance}.) - p;
  gl_Position = vec4(p.x / ${camera.width / 2}., -p.y / ${camera.height / 2}., -p.z / 1100., view.z / ${camera.distance}.);
}`;

// A small analytic studio environment. The two rectangular softboxes and
// strip light reflect in the enamel and chrome as the model moves.
export const fragment = `#version 300 es
precision highp float;
in vec3 point;
in vec3 N;
in vec3 view;
flat in int finish;
uniform int lamps;
uniform vec4 travel;
out vec4 result;

const vec3 night = vec3(.021, .057, .116);
const vec3 sky = vec3(.50, .69, .885);
const vec3 cobalt = vec3(.105, .455, .735);
const vec3 lamp[4] = vec3[4](vec3(.09, .89, 1.), vec3(.11, 1., .59), vec3(1., .37, .72), vec3(1., .61, .11));

float box(vec2 p, vec2 b, float r) {
  vec2 d = abs(p) - b + r;
  return length(max(d, 0.)) + min(max(d.x, d.y), 0.) - r;
}
float slot(float x, float center, float halfWidth, float blur) {
  return 1. - smoothstep(halfWidth - blur, halfWidth + blur, abs(x - center));
}
float light(vec2 ray, vec2 center, vec2 size, float blur) {
  return 1. - smoothstep(-blur, blur, box(ray - center, size, min(size.x, size.y) * .45));
}
float studio(vec3 r) {
  // Stereographic projection of an environment, with a little parallax.
  vec2 uv = r.xy / max(.05, 1. + r.z) + (point.xy - vec2(450.,370.)) * .00035;
  float top = light(uv, vec2(-.28,-.455), vec2(.46,.087), .052);
  float left = light(uv, vec2(-.975,-.49), vec2(.069,.63), .041);
  float right = light(uv, vec2(.582,-.57), vec2(.132,.425), .065);
  float strip = light(uv, vec2(.53,-1.28), vec2(.58,.05), .036);
  return .52 * top * (1. - smoothstep(-.17,.08,uv.x))
       + .98 * left * (1. - smoothstep(-.18,.17,uv.y))
       + .60 * right + .92 * strip * smoothstep(-.08,.13,uv.x)
       + .11 * light(uv, vec2(-.56,.83), vec2(.54,.12), .11);
}
vec3 chrome(vec3 r) {
  float h = r.y + .14 * r.x;
  vec3 tint = mix(vec3(.76,.82,.92), vec3(.34,.40,.49), smoothstep(-.80, .31, h));
  tint += .25 * slot(h,-.49,.21,.16) + .18 * slot(h,.34,.085,.075);
  tint *= 1. - .4 * slot(h,.115,.115,.09);
  tint += vec3(.27,.20,.14) * smoothstep(.40,1.,h);
  return tint + studio(r) * .72;
}
vec3 enamel(vec3 n, vec3 r, float fresnel) {
  float height = clamp(point.y / 750., 0., 1.);
  float bounce = smoothstep(.02, .98, height);
  vec3 paint = mix(sky, cobalt, bounce);
  float facing = max(0., n.z);
  float shade = min(1., 1. + .08 * facing - .08 * n.x - .31 * n.y);
  paint *= shade * (.68 + .32 * facing);
  paint *= 1. - .24 * smoothstep(24., 300., -point.z);
  paint += vec3(.072,.075,.095) * max(0., -n.y);
  paint += vec3(.09,.06,.041) * max(0., n.y);
  paint += vec3(.29,.23,.145) * fresnel;
  paint += vec3(.22,.155,.15) * pow(max(0.,-n.x), 3.);
  paint += studio(r) * (vec3(.64,.53,.4) + fresnel * .45);

  // Back cover joint and cooling slits run around the real side walls.
  paint *= 1. - .55 * slot(point.z,-137.,1.45,1.);
  paint += .105 * slot(point.z,-140.,1.4,1.);
  float louver = box(vec2(point.z + 218., mod(point.y + 4.,18.) - 9.), vec2(47., 3.8), 3.8);
  if (point.y > 245. && point.y < 486.) {
    paint *= 1. - .84 * (1. - smoothstep(-.85,.85,louver));
    paint += .085 * slot(louver,1.2,.6,.54);
  }

  // The channel well casts a tight shadow across the enamel.
  float frame = max(0., box(point.xy - vec2(450.,334.), vec2(401.,266.),78.));
  float dial = max(0., length(point.xy - vec2(${powerX}.,661.)) - 45.);
  float well = max(0., box(point.xy - vec2(450.,660.), vec2(300.,51.),23.));
  paint *= 1. - .29 * exp(-frame * .096) - .33 * exp(-dial * .19);
  paint *= 1. - .44 * exp(-well * .17);
  vec2 p = point.xy - vec2(59.,656.);
  p.x -= clamp(round(p.x / 16.), 0., 4.) * 16.;
  float d = box(p, vec2(4.55,29.),4.55);
  paint *= 1. - .35 * exp(-max(d,0.) * .38);
  paint += vec3(.14,.19,.23) * smoothstep(0., 27., p.y) * slot(d,.9,.65,.65);
  paint = mix(night * (.65 + .38 * smoothstep(-10.,27.,p.y)), paint, smoothstep(-.7,.65,d));
  return paint;
}
vec3 preset(vec3 n, vec3 r) {
  const vec4 centers = vec4(${presets.map(({ x }) => x + ".").join(", ")});
  int index = finish - ${surface.home};
  bool lit = (lamps & (1 << index)) != 0;
  float hover = clamp(-travel[index] / .16, 0., 1.);
  vec2 p = point.xy - vec2(centers[index], 653. + travel[index] * 4.);
  float bottom = smoothstep(-38.,38.,p.y);
  vec3 ivory = mix(vec3(1.,.986,.91), vec3(.84,.845,.81), bottom);
  vec3 ink = mix(vec3(.105,.2,.32), vec3(.037,.097,.183), bottom);
  vec3 cap = lit ? ink : ivory;
  cap *= .65 + .35 * n.z - .17 * max(n.y,0.);
  cap += .21 * max(-n.y,0.) + .16 * studio(r) + .065 * hover;
  cap *= 1. - .28 * travel[index] * smoothstep(23.,40.,abs(p.y));
  // A light pipe set into the moving cap, including the reflected light on its lip.
  float d = box(p - vec2(0.,18.),vec2(20.,3.7),3.7);
  float aa = max(.45, fwidth(d) * .65);
  cap += .15 * smoothstep(17.,22.,p.y) * slot(d,1.,1.,aa);
  if (lit) cap += lamp[index] * .38 * exp(-max(d,0.) * .26);
  vec3 lens = lit ? lamp[index] + .46 * slot(p.y,17.,1.,2.) : mix(vec3(.24,.28,.32), lamp[index], .8 * hover);
  return mix(lens, cap, smoothstep(-aa,aa,d));
}
vec3 switchCap(vec3 n, vec3 r) {
  vec2 p = point.xy - vec2(${powerX}.,656.);
  vec3 cap = mix(vec3(1.,.41,.18), vec3(.73,.20,.06), smoothstep(-34.,56.,p.y));
  cap *= .68 + .32 * n.z;
  cap += .26 * max(-n.y,0.) + .29 * studio(r);
  // Raised ivory power mark.
  float ring = abs(length(p - vec2(0.,1.5)) - 12.4) - 1.82;
  ring = max(ring, -p.y - abs(p.x) * 1.29);
  float stem = box(p + vec2(0.,8.), vec2(1.83,8.),1.8);
  return mix(cap, vec3(1.,.948,.814), 1. - smoothstep(-.63,.63,min(ring,stem)));
}
void main() {
  vec3 n = normalize(N);
  vec3 v = normalize(view);
  vec3 r = reflect(-v, n);
  float edge = pow(1. - max(0.,dot(n,v)), 3.);
  vec3 rgb;
  if (finish == ${surface.case}) {
    rgb = enamel(n,r,edge);
  } else if (finish == ${surface.steel}) {
    rgb = chrome(r);
  } else if (finish == ${surface.seal}) {
    rgb = night + .048 * n.z + .09 * edge + .15 * studio(r) + .08 * max(0.,-r.y);
  } else if (finish == ${surface.glass}) {
    rgb = night;
  } else if (finish == ${surface.rubber}) {
    rgb = night + .06 * edge + .08 * studio(r) + .07 * max(0.,-n.y);
    rgb += vec3(.28,.39,.55) * slot(point.y,751.,5.,1.8);
    rgb += .06 * smoothstep(771.,782.,point.y);
  } else if (finish == ${surface.key}) {
    rgb = switchCap(n,r);
  } else {
    rgb = preset(n,r);
  }
  float grain = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711,.005837))));
  result = vec4(rgb + (grain - .5) / 96., 1.);
}`;
