// [Claude] 2 Jan 2027: the Routes list in short, shared by the website and /admin (made from src/routes-data.mjs by
// /home/user/sitegen; a new route is added there). routeSlug on a NORX run must be one of these. start is [lat, lng].
export const ROUTE_NAMES = Object.freeze({
 "theng-5k": {
  "name": "เตว แวด เทิง 5K",
  "km": 4.2,
  "up": 103,
  "type": "road",
  "area": "theng",
  "level": "easy",
  "guide": false,
  "start": [
   19.6895,
   100.18907
  ]
 },
 "theng-10k": {
  "name": "เตว แวด เทิง 10K",
  "km": 11.1,
  "up": 112,
  "type": "road",
  "area": "theng",
  "level": "easy",
  "guide": false,
  "start": [
   19.68958,
   100.18908
  ]
 },
 "doitha-9k": {
  "name": "ดอยทา 9K",
  "km": 9.2,
  "up": 639,
  "type": "trail",
  "area": "theng",
  "level": "mid",
  "guide": false,
  "start": [
   19.66041,
   100.20321
  ]
 },
 "doitha-10k": {
  "name": "ดอยทา 10K",
  "km": 10.7,
  "up": 511,
  "type": "trail",
  "area": "theng",
  "level": "mid",
  "guide": false,
  "start": [
   19.66143,
   100.20183
  ]
 },
 "pangkhon-20k": {
  "name": "ปางขอน 20K สันกิ้งก่า",
  "km": 20.8,
  "up": 989,
  "type": "trail",
  "area": "pangkhon",
  "level": "hard",
  "guide": true,
  "start": [
   19.89669,
   99.62078
  ]
 },
 "pangkhon-12k": {
  "name": "ปางขอน 12K",
  "km": 13.7,
  "up": 433,
  "type": "trail",
  "area": "pangkhon",
  "level": "mid",
  "guide": false,
  "start": [
   19.89669,
   99.62078
  ]
 },
 "maemon-17k": {
  "name": "ดอยแม่มอญ 17K",
  "km": 17.2,
  "up": 770,
  "type": "trail",
  "area": "pangkhon",
  "level": "mid",
  "guide": false,
  "start": [
   19.81387,
   99.64198
  ]
 },
 "likhai-13k": {
  "name": "ลิไข่ 13K",
  "km": 12.9,
  "up": 883,
  "type": "trail",
  "area": "likhai",
  "level": "mid",
  "guide": true,
  "start": [
   20.04784,
   99.82291
  ]
 },
 "likhai-7k": {
  "name": "ลิไข่ 7K Easy Trail",
  "km": 8.9,
  "up": 301,
  "type": "trail",
  "area": "likhai",
  "level": "easy",
  "guide": false,
  "start": [
   20.03784,
   99.83228
  ]
 },
 "maesalong-38k": {
  "name": "ดอยแม่สลอง 38K",
  "km": 38.9,
  "up": 1473,
  "type": "trail",
  "area": "likhai",
  "level": "hard",
  "guide": true,
  "start": [
   20.11112,
   99.72761
  ]
 },
 "phamee-18k": {
  "name": "ผาหมี 18K",
  "km": 18.5,
  "up": 972,
  "type": "trail",
  "area": "phamee",
  "level": "hard",
  "guide": true,
  "start": [
   20.39849,
   99.86646
  ]
 },
 "khaokhwai": {
  "name": "ดอยเขาควายแก้ว",
  "km": 2.6,
  "up": 154,
  "type": "trail",
  "area": "khaokhwai",
  "level": "easy",
  "guide": false,
  "start": [
   19.88584,
   99.81098
  ]
 }
});
export const ROUTE_AREAS = Object.freeze({"theng":"เทิง","pangkhon":"ปางขอน · แม่มอญ","likhai":"ลิไข่ · แม่สลอง","khaokhwai":"ดอยเขาควาย","phamee":"ผาหมี"});
export const isRouteSlug = (s) => typeof s === "string" && Object.prototype.hasOwnProperty.call(ROUTE_NAMES, s);
