// Compatibility entry point: V1.0 supersedes the planar V0.9 checks.
import './atlas-validate-v1.mjs';
import {copyFileSync} from 'node:fs';
copyFileSync(new URL('./atlas-validation-v1.json',import.meta.url),new URL('./atlas-validation.json',import.meta.url));
