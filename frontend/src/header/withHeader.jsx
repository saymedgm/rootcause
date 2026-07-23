import Header from "./Header";
const withHeader = (Component) => {
  return function (...args) {
    return (
      <>
        <Header />
        <Component {...args} />
      </>
    );
  };
};
export default withHeader;
