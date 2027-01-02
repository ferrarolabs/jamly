// Jest has no native animation runtime: every test gets the library's own mock.
// It jumps to an animation's end, so how a line moves is checked in the browser.
module.exports = require('react-native-reanimated/mock');
