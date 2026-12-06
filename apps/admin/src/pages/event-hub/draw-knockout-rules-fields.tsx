import { Form, Switch } from 'antd';

interface DrawKnockoutRulesFieldsProps {
  /** Main draw built from group places: units are kept apart when the places are filled; its BYEs follow the group rules. */
  groupFed: boolean;
}

/** MAIN draws only: keep units apart in the bracket and split the BYEs evenly between the halves. */
export function DrawKnockoutRulesFields({ groupFed }: DrawKnockoutRulesFieldsProps) {
  return (
    <>
      <Form.Item
        name="separateByUnit"
        label="Tách VĐV cùng đơn vị"
        valuePropName="checked"
        extra={groupFed ? 'Hạt giống và luật nhất–nhì cùng bảng được ưu tiên trước, rồi mới tách đơn vị.' : 'Hạt giống được ưu tiên trước, rồi mới tách đơn vị.'}
      >
        <Switch />
      </Form.Item>
      {!groupFed && (
        <Form.Item
          name="balanceByesByHalf"
          label="Chia đều BYE cho hai nửa nhánh"
          valuePropName="checked"
          extra="BYE vẫn dành cho hạt giống cao nhất; hai nửa nhánh chênh nhau tối đa 1 BYE."
        >
          <Switch />
        </Form.Item>
      )}
    </>
  );
}
